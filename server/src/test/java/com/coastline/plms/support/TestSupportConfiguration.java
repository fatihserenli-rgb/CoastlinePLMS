package com.coastline.plms.support;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.coastline.plms.application.mail.MailGateway;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Replaces the system clock and the SMTP gateway in integration tests. */
@TestConfiguration(proxyBeanMethods = false)
public class TestSupportConfiguration {

    @Bean
    @Primary
    MutableClock testClock() {
        return new MutableClock(Instant.parse("2026-11-01T09:00:00Z"));
    }

    @Bean
    @Primary
    RecordingMailGateway recordingMailGateway() {
        return new RecordingMailGateway();
    }

    /** A clock that tests can move forward. */
    public static class MutableClock extends Clock {

        private volatile Instant now;

        MutableClock(Instant start) {
            this.now = start;
        }

        public void advance(Duration d) {
            now = now.plus(d);
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }

    /** Keeps the e-mails instead of sending them. */
    public static class RecordingMailGateway implements MailGateway {

        private final List<MailMessage> sent = new ArrayList<>();
        private volatile String failWith;

        @Override
        public synchronized void send(MailMessage message) {
            if (failWith != null) {
                throw new IllegalStateException(failWith);
            }
            sent.add(message);
        }

        /** The mail server cannot be reached (UC-16 5a) until {@code failWith(null)}. */
        public void failWith(String error) {
            this.failWith = error;
        }

        public synchronized List<MailMessage> to(String address) {
            return sent.stream().filter(m -> m.to().equalsIgnoreCase(address)).toList();
        }

        /** The token of the last link with the given path (e.g. "/verify-email") sent to the address. */
        public synchronized Optional<String> lastToken(String address, String path) {
            Pattern p = Pattern.compile(Pattern.quote(path) + "\\?token=([A-Za-z0-9_-]+)");
            List<MailMessage> mails = to(address);
            for (int i = mails.size() - 1; i >= 0; i--) {
                Matcher m = p.matcher(mails.get(i).text());
                if (m.find()) {
                    return Optional.of(m.group(1));
                }
            }
            return Optional.empty();
        }
    }

    /** Keeps the notifications of the devices instead of sending them to a push service (step 9). */
    @Bean
    @Primary
    RecordingPushGateway recordingPushGateway() {
        return new RecordingPushGateway();
    }

    public static class RecordingPushGateway implements com.coastline.plms.application.notification.PushGateway {

        public record Sent(PushSubscription to, PushMessage message) {
        }

        private final List<Sent> sent = new ArrayList<>();
        /** endpoints the push service answers "gone" for (the browser withdrew the permission) */
        public final java.util.Set<String> gone = java.util.concurrent.ConcurrentHashMap.newKeySet();

        @Override
        public synchronized Outcome send(PushSubscription subscription, PushMessage message) {
            if (gone.contains(subscription.endpoint())) {
                return new Outcome(Result.GONE, "HTTP 410");
            }
            sent.add(new Sent(subscription, message));
            return new Outcome(Result.SENT, null);
        }

        @Override
        public String publicKey() {
            return "BTestPublicKey";
        }

        public synchronized List<Sent> to(String endpoint) {
            return sent.stream().filter(s -> s.to().endpoint().equals(endpoint)).toList();
        }
    }

    /** Lets tests give a patron open loans or fines before lending exists (step 6, FR-7). */
    @Bean
    FakeObligations fakeObligations() {
        return new FakeObligations();
    }

    public static class FakeObligations implements com.coastline.plms.application.patron.ObligationSource {

        private final java.util.Map<java.util.UUID, com.coastline.plms.domain.patron.OpenObligations> open =
                new java.util.concurrent.ConcurrentHashMap<>();

        public void set(java.util.UUID patronId, com.coastline.plms.domain.patron.OpenObligations o) {
            open.put(patronId, o);
        }

        @Override
        public com.coastline.plms.domain.patron.OpenObligations obligationsOf(java.util.UUID libraryId,
                java.util.UUID patronId) {
            return open.getOrDefault(patronId, com.coastline.plms.domain.patron.OpenObligations.NONE);
        }
    }
}
