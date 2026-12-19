package com.coastline.plms.infrastructure.persistence;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.notification.PushGateway.PushSubscription;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores the Web Push subscriptions of the devices (table push_subscription). */
@Repository
public class PushSubscriptionRepository {

    private final JdbcClient jdbc;

    public PushSubscriptionRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** A browser has one subscription per endpoint; subscribing again moves it to this session. */
    public void save(UUID libraryId, UUID sessionId, PushSubscription s, Instant now) {
        jdbc.sql("""
                INSERT INTO push_subscription (id, library_id, session_id, endpoint, p256dh, auth, created_at)
                VALUES (:id, :lib, :session, :endpoint, :p256dh, :auth, :now)
                ON CONFLICT (endpoint) DO UPDATE SET library_id = :lib, session_id = :session, p256dh = :p256dh,
                    auth = :auth, last_error = NULL
                """)
                .param("id", UUID.randomUUID())
                .param("lib", libraryId)
                .param("session", sessionId)
                .param("endpoint", s.endpoint())
                .param("p256dh", s.p256dh())
                .param("auth", s.auth())
                .param("now", Jdbc.ts(now))
                .update();
    }

    public void delete(UUID sessionId, String endpoint) {
        jdbc.sql("DELETE FROM push_subscription WHERE session_id = :session AND endpoint = :endpoint")
                .param("session", sessionId)
                .param("endpoint", endpoint)
                .update();
    }

    /** The device was signed out (UC-24): it no longer gets the notifications of the library. */
    public void deleteOfSession(UUID sessionId) {
        jdbc.sql("DELETE FROM push_subscription WHERE session_id = :session").param("session", sessionId).update();
    }

    public void deleteEndpoint(String endpoint) {
        jdbc.sql("DELETE FROM push_subscription WHERE endpoint = :endpoint").param("endpoint", endpoint).update();
    }

    /** The subscriptions of the devices that are still logged in (FR-53: notifications reach every own device). */
    public List<PushSubscription> activeOfLibrary(UUID libraryId, Instant now) {
        return jdbc.sql("""
                SELECT p.endpoint, p.p256dh, p.auth FROM push_subscription p
                  JOIN user_session s ON s.id = p.session_id
                 WHERE p.library_id = :lib AND s.revoked_at IS NULL AND s.expires_at > :now
                """)
                .param("lib", libraryId)
                .param("now", Jdbc.ts(now))
                .query((rs, row) -> new PushSubscription(rs.getString("endpoint"), rs.getString("p256dh"),
                        rs.getString("auth")))
                .list();
    }

    public List<PushSubscription> ofSession(UUID sessionId) {
        return jdbc.sql("SELECT endpoint, p256dh, auth FROM push_subscription WHERE session_id = :session")
                .param("session", sessionId)
                .query((rs, row) -> new PushSubscription(rs.getString("endpoint"), rs.getString("p256dh"),
                        rs.getString("auth")))
                .list();
    }

    public void recordResult(String endpoint, Instant at, String error) {
        if (error == null) {
            jdbc.sql("UPDATE push_subscription SET last_sent_at = :at, last_error = NULL WHERE endpoint = :endpoint")
                    .param("endpoint", endpoint)
                    .param("at", Jdbc.ts(at))
                    .update();
        } else {
            jdbc.sql("UPDATE push_subscription SET last_error = :error WHERE endpoint = :endpoint")
                    .param("endpoint", endpoint)
                    .param("error", error.length() > 300 ? error.substring(0, 300) : error)
                    .update();
        }
    }
}
