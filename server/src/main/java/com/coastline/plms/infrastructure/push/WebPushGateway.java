package com.coastline.plms.infrastructure.push;

import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import com.coastline.plms.application.notification.PushGateway;
import com.coastline.plms.infrastructure.persistence.AppSettingRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * Web Push with the means of the JDK (FR-53): the message is encrypted for the browser with "aes128gcm" (RFC 8291,
 * RFC 8188) and the request is signed with the VAPID key of the server (RFC 8292). The key pair is created at the first
 * use and kept in the database (table app_setting), so that subscriptions stay valid after a restart.
 */
@Component
public class WebPushGateway implements PushGateway {

    static final String PRIVATE_KEY = "vapid.private";
    static final String PUBLIC_KEY = "vapid.public";
    private static final int RECORD_SIZE = 4096;
    private static final Base64.Encoder B64URL = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64URL_DECODER = Base64.getUrlDecoder();

    private final AppSettingRepository settings;
    private final ObjectMapper json;
    private final Clock clock;
    private final String subject;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final SecureRandom random = new SecureRandom();
    private volatile Vapid vapid;

    public WebPushGateway(AppSettingRepository settings, ObjectMapper json, Clock clock,
            @Value("${plms.push.subject:mailto:no-reply@plms.local}") String subject) {
        this.settings = settings;
        this.json = json;
        this.clock = clock;
        this.subject = subject;
    }

    record Vapid(PrivateKey privateKey, String publicKey) {
    }

    @Override
    public String publicKey() {
        return vapid().publicKey();
    }

    @Override
    public Outcome send(PushSubscription s, PushMessage message) {
        try {
            Map<String, String> payload = new LinkedHashMap<>();
            payload.put("title", message.title());
            payload.put("body", message.body());
            payload.put("url", message.url());
            payload.put("tag", message.tag());
            byte[] body = encrypt(json.writeValueAsBytes(payload), B64URL_DECODER.decode(s.p256dh()),
                    B64URL_DECODER.decode(s.auth()), newKeyPair(), randomSalt());
            URI endpoint = URI.create(s.endpoint());
            HttpRequest request = HttpRequest.newBuilder(endpoint)
                    .timeout(Duration.ofSeconds(10))
                    .header("TTL", "86400")
                    .header("Urgency", "normal")
                    .header("Content-Encoding", "aes128gcm")
                    .header("Content-Type", "application/octet-stream")
                    .header("Authorization", "vapid t=" + jwt(origin(endpoint)) + ", k=" + publicKey())
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body))
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status >= 200 && status < 300) {
                return new Outcome(Result.SENT, null);
            }
            if (status == 404 || status == 410) {
                return new Outcome(Result.GONE, "HTTP " + status);
            }
            return new Outcome(Result.FAILED, "HTTP " + status + " " + abbreviate(response.body()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new Outcome(Result.FAILED, "interrupted");
        } catch (Exception e) {
            return new Outcome(Result.FAILED, e.getClass().getSimpleName() + ": " + abbreviate(e.getMessage()));
        }
    }

    // ------------------------------------------------------------------ RFC 8291 / RFC 8188

    /**
     * The encrypted body: header (salt, record size, key id = the public key of this message) and one record.
     *
     * @param uaPublic  the public key of the browser (65 bytes, uncompressed)
     * @param authSecret the authentication secret of the browser (16 bytes)
     */
    static byte[] encrypt(byte[] plaintext, byte[] uaPublic, byte[] authSecret, KeyPair asKeys, byte[] salt)
            throws GeneralSecurityException {
        byte[] asPublic = uncompressed((ECPublicKey) asKeys.getPublic());
        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(asKeys.getPrivate());
        ka.doPhase(publicKey(uaPublic), true);
        byte[] ecdhSecret = ka.generateSecret();

        byte[] keyInfo = concat("WebPush: info".getBytes(StandardCharsets.US_ASCII), new byte[] { 0 }, uaPublic,
                asPublic);
        byte[] ikm = hkdf(authSecret, ecdhSecret, keyInfo, 32);
        byte[] cek = hkdf(salt, ikm, concat("Content-Encoding: aes128gcm".getBytes(StandardCharsets.US_ASCII),
                new byte[] { 0 }), 16);
        byte[] nonce = hkdf(salt, ikm, concat("Content-Encoding: nonce".getBytes(StandardCharsets.US_ASCII),
                new byte[] { 0 }), 12);

        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] record = aes.doFinal(concat(plaintext, new byte[] { 2 })); // 0x02: the last record, no padding

        ByteBuffer header = ByteBuffer.allocate(16 + 4 + 1 + asPublic.length);
        header.put(salt).putInt(RECORD_SIZE).put((byte) asPublic.length).put(asPublic);
        return concat(header.array(), record);
    }

    /** HKDF with SHA-256 (RFC 5869), for outputs of at most 32 bytes. */
    static byte[] hkdf(byte[] salt, byte[] ikm, byte[] info, int length) throws GeneralSecurityException {
        byte[] prk = hmac(salt, ikm);
        return Arrays.copyOf(hmac(prk, concat(info, new byte[] { 1 })), length);
    }

    static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }

    // ------------------------------------------------------------------ VAPID (RFC 8292)

    String jwt(String audience) throws Exception {
        String header = B64URL.encodeToString("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes(StandardCharsets.UTF_8));
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("aud", audience);
        claims.put("exp", clock.instant().plus(Duration.ofHours(12)).getEpochSecond());
        claims.put("sub", subject);
        String body = B64URL.encodeToString(json.writeValueAsBytes(claims));
        Signature es256 = Signature.getInstance("SHA256withECDSAinP1363Format");
        es256.initSign(vapid().privateKey());
        es256.update((header + "." + body).getBytes(StandardCharsets.US_ASCII));
        return header + "." + body + "." + B64URL.encodeToString(es256.sign());
    }

    private Vapid vapid() {
        Vapid v = vapid;
        if (v != null) {
            return v;
        }
        synchronized (this) {
            if (vapid == null) {
                vapid = loadOrCreate();
            }
            return vapid;
        }
    }

    private Vapid loadOrCreate() {
        try {
            if (settings.get(PRIVATE_KEY).isEmpty()) {
                KeyPair pair = newKeyPair();
                // another server process may have been quicker: the stored pair wins
                String priv = Base64.getEncoder().encodeToString(pair.getPrivate().getEncoded());
                String pub = B64URL.encodeToString(uncompressed((ECPublicKey) pair.getPublic()));
                if (settings.putIfAbsent(PRIVATE_KEY, priv).equals(priv)) {
                    settings.putIfAbsent(PUBLIC_KEY, pub);
                }
            }
            PrivateKey priv = KeyFactory.getInstance("EC")
                    .generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(settings.get(PRIVATE_KEY).orElseThrow())));
            return new Vapid(priv, settings.get(PUBLIC_KEY).orElseThrow());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("VAPID keys could not be created", e);
        }
    }

    // ------------------------------------------------------------------ helpers

    static KeyPair newKeyPair() {
        try {
            KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC");
            kpg.initialize(new ECGenParameterSpec("secp256r1"));
            return kpg.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private byte[] randomSalt() {
        byte[] salt = new byte[16];
        random.nextBytes(salt);
        return salt;
    }

    /** 0x04 || x || y, each 32 bytes. */
    static byte[] uncompressed(ECPublicKey key) {
        return concat(new byte[] { 4 }, unsigned32(key.getW().getAffineX()), unsigned32(key.getW().getAffineY()));
    }

    static ECPublicKey publicKey(byte[] uncompressed) throws GeneralSecurityException {
        if (uncompressed.length != 65 || uncompressed[0] != 4) {
            throw new GeneralSecurityException("not an uncompressed P-256 key");
        }
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(uncompressed, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(uncompressed, 33, 65));
        AlgorithmParameters p = AlgorithmParameters.getInstance("EC");
        p.init(new ECGenParameterSpec("secp256r1"));
        ECParameterSpec spec = p.getParameterSpec(ECParameterSpec.class);
        return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x, y), spec));
    }

    private static byte[] unsigned32(BigInteger n) {
        byte[] b = n.toByteArray();
        if (b.length == 32) {
            return b;
        }
        byte[] out = new byte[32];
        int len = Math.min(b.length, 32);
        System.arraycopy(b, b.length - len, out, 32 - len, len);
        return out;
    }

    static byte[] concat(byte[]... parts) {
        int n = 0;
        for (byte[] p : parts) {
            n += p.length;
        }
        byte[] out = new byte[n];
        int at = 0;
        for (byte[] p : parts) {
            System.arraycopy(p, 0, out, at, p.length);
            at += p.length;
        }
        return out;
    }

    private static String origin(URI uri) {
        return uri.getScheme() + "://" + uri.getHost() + (uri.getPort() == -1 ? "" : ":" + uri.getPort());
    }

    private static String abbreviate(String s) {
        if (s == null) {
            return "";
        }
        return s.length() > 200 ? s.substring(0, 200) : s;
    }
}
