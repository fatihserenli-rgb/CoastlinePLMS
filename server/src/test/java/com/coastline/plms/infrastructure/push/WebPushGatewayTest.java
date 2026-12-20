package com.coastline.plms.infrastructure.push;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import com.coastline.plms.application.notification.PushGateway.PushMessage;
import com.coastline.plms.application.notification.PushGateway.PushSubscription;
import com.coastline.plms.application.notification.PushGateway.Result;
import com.coastline.plms.infrastructure.persistence.AppSettingRepository;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Web Push (FR-53): a fake push service receives the request; the test decrypts it as a browser would (RFC 8291) and
 * checks the VAPID signature (RFC 8292).
 */
class WebPushGatewayTest {

    static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    static final Base64.Decoder UNB64 = Base64.getUrlDecoder();
    static final ObjectMapper json = JsonMapper.builder().build();

    HttpServer server;
    final AtomicReference<byte[]> body = new AtomicReference<>();
    final Map<String, String> headers = new HashMap<>();
    volatile int answer = 201;
    WebPushGateway gateway;

    /** The settings table in memory. */
    static class MemorySettings extends AppSettingRepository {
        final Map<String, String> values = new HashMap<>();

        MemorySettings() {
            super(null);
        }

        @Override
        public Optional<String> get(String name) {
            return Optional.ofNullable(values.get(name));
        }

        @Override
        public String putIfAbsent(String name, String value) {
            return values.computeIfAbsent(name, k -> value);
        }
    }

    @BeforeEach
    void pushService() throws Exception {
        server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.createContext("/push/", exchange -> {
            body.set(exchange.getRequestBody().readAllBytes());
            exchange.getRequestHeaders().forEach((k, v) -> headers.put(k.toLowerCase(), v.get(0)));
            exchange.sendResponseHeaders(answer, -1);
            exchange.close();
        });
        server.start();
        gateway = new WebPushGateway(new MemorySettings(), json,
                Clock.fixed(Instant.parse("2026-11-13T09:00:00Z"), ZoneOffset.UTC), "mailto:test@plms.local");
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void theBrowserCanDecryptTheMessage() throws Exception {
        KeyPair browser = WebPushGateway.newKeyPair();
        byte[] auth = new byte[16];
        new java.security.SecureRandom().nextBytes(auth);
        String endpoint = "http://localhost:" + server.getAddress().getPort() + "/push/abc";
        PushSubscription s = new PushSubscription(endpoint,
                B64.encodeToString(WebPushGateway.uncompressed((ECPublicKey) browser.getPublic())), B64.encodeToString(auth));

        var outcome = gateway.send(s, new PushMessage("Due soon",
                "Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).", "/patrons/1", "DUE_SOON:x"));
        assertThat(outcome.result()).isEqualTo(Result.SENT);
        assertThat(headers.get("content-encoding")).isEqualTo("aes128gcm");
        assertThat(headers.get("ttl")).isEqualTo("86400");

        JsonNode payload = json.readTree(decrypt(body.get(), browser, auth));
        assertThat(payload.get("title").asString()).isEqualTo("Due soon");
        assertThat(payload.get("body").asString()).isEqualTo("Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).");
        assertThat(payload.get("url").asString()).isEqualTo("/patrons/1");

        // VAPID: the token is signed with the key that is given to the browsers, for the origin of the endpoint
        String authorization = headers.get("authorization");
        assertThat(authorization).startsWith("vapid t=").contains(", k=" + gateway.publicKey());
        String jwt = authorization.substring("vapid t=".length(), authorization.indexOf(','));
        String[] parts = jwt.split("\\.");
        JsonNode claims = json.readTree(UNB64.decode(parts[1]));
        assertThat(claims.get("aud").asString()).isEqualTo("http://localhost:" + server.getAddress().getPort());
        assertThat(claims.get("sub").asString()).isEqualTo("mailto:test@plms.local");
        assertThat(claims.get("exp").asLong()).isEqualTo(Instant.parse("2026-11-13T21:00:00Z").getEpochSecond());
        Signature es256 = Signature.getInstance("SHA256withECDSAinP1363Format");
        es256.initVerify(WebPushGateway.publicKey(UNB64.decode(gateway.publicKey())));
        es256.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        assertThat(es256.verify(UNB64.decode(parts[2]))).isTrue();
    }

    @Test
    void theExampleOfRfc8291() throws Exception { // Appendix A
        java.security.spec.ECParameterSpec p256 = ((ECPublicKey) WebPushGateway.newKeyPair().getPublic()).getParams();
        byte[] asPublic = UNB64.decode("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
        java.security.PrivateKey asPrivate = java.security.KeyFactory.getInstance("EC").generatePrivate(
                new java.security.spec.ECPrivateKeySpec(new java.math.BigInteger(1,
                        UNB64.decode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw")), p256));
        KeyPair as = new KeyPair(WebPushGateway.publicKey(asPublic), asPrivate);
        byte[] body = WebPushGateway.encrypt("When I grow up, I want to be a watermelon".getBytes(StandardCharsets.UTF_8),
                UNB64.decode("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
                UNB64.decode("BTBZMqHH6r4Tts7J_aSIgg"), as, UNB64.decode("DGv6ra1nlYgDCS1FRnbzlw"));
        assertThat(B64.encodeToString(body)).isEqualTo("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZ"
                + "IIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQex"
                + "SgSxsj_Qulcy4a-fN");
    }

    @Test
    void aWithdrawnSubscriptionIsGone() throws Exception {
        KeyPair browser = WebPushGateway.newKeyPair();
        PushSubscription s = new PushSubscription("http://localhost:" + server.getAddress().getPort() + "/push/x",
                B64.encodeToString(WebPushGateway.uncompressed((ECPublicKey) browser.getPublic())),
                B64.encodeToString(new byte[16]));
        answer = 410;
        assertThat(gateway.send(s, new PushMessage("t", "b", "/", "x")).result()).isEqualTo(Result.GONE);
        answer = 500;
        assertThat(gateway.send(s, new PushMessage("t", "b", "/", "x")).result()).isEqualTo(Result.FAILED);
        assertThat(gateway.send(new PushSubscription(s.endpoint(), "broken", "x"), new PushMessage("t", "b", "/", "x"))
                .result()).isEqualTo(Result.FAILED);
    }

    @Test
    void theKeysStayTheSame() {
        String first = gateway.publicKey();
        assertThat(first).isEqualTo(gateway.publicKey());
        assertThat(UNB64.decode(first)).hasSize(65);
    }

    /** What the browser does (RFC 8291 section 3.4, RFC 8188). */
    static byte[] decrypt(byte[] body, KeyPair browser, byte[] auth) throws Exception {
        ByteBuffer b = ByteBuffer.wrap(body);
        byte[] salt = new byte[16];
        b.get(salt);
        assertThat(b.getInt()).isEqualTo(4096);
        byte[] asPublic = new byte[b.get()];
        b.get(asPublic);
        byte[] record = new byte[b.remaining()];
        b.get(record);

        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(browser.getPrivate());
        ka.doPhase(WebPushGateway.publicKey(asPublic), true);
        byte[] uaPublic = WebPushGateway.uncompressed((ECPublicKey) browser.getPublic());
        byte[] ikm = WebPushGateway.hkdf(auth, ka.generateSecret(),
                WebPushGateway.concat("WebPush: info".getBytes(StandardCharsets.US_ASCII), new byte[] { 0 }, uaPublic,
                        asPublic), 32);
        byte[] cek = WebPushGateway.hkdf(salt, ikm, "Content-Encoding: aes128gcm\0".getBytes(StandardCharsets.US_ASCII), 16);
        byte[] nonce = WebPushGateway.hkdf(salt, ikm, "Content-Encoding: nonce\0".getBytes(StandardCharsets.US_ASCII), 12);
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] plain = aes.doFinal(record);
        assertThat(plain[plain.length - 1]).isEqualTo((byte) 2);
        return Arrays.copyOf(plain, plain.length - 1);
    }
}
