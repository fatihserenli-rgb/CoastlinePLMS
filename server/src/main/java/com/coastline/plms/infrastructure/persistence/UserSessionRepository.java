package com.coastline.plms.infrastructure.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.account.UserSession;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores the logins of users on their devices (table user_session). */
@Repository
public class UserSessionRepository {

    private final JdbcClient jdbc;

    public UserSessionRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(UserSession s) {
        jdbc.sql("""
                INSERT INTO user_session (id, user_id, library_id, token_hash, device_name, platform, created_at,
                                          last_seen_at, expires_at, revoked_at, role, patron_id)
                VALUES (:id, :user, :lib, :hash, :device, :platform, :created, :seen, :expires, NULL, :role, :patron)
                """)
                .param("id", s.id())
                .param("user", s.userId())
                .param("lib", s.libraryId())
                .param("hash", s.tokenHash())
                .param("device", s.deviceName())
                .param("platform", s.platform())
                .param("created", Jdbc.ts(s.createdAt()))
                .param("seen", Jdbc.ts(s.lastSeenAt()))
                .param("expires", Jdbc.ts(s.expiresAt()))
                .param("role", s.role())
                .param("patron", s.patronId())
                .update();
    }

    public Optional<UserSession> findByTokenHash(String hash) {
        return jdbc.sql("SELECT * FROM user_session WHERE token_hash = :hash")
                .param("hash", hash)
                .query(UserSessionRepository::map)
                .optional();
    }

    /** Records that the session was used and extends its lifetime (sliding expiry). */
    public void touch(UUID id, Instant now, Instant expiresAt) {
        jdbc.sql("UPDATE user_session SET last_seen_at = :now, expires_at = :expires WHERE id = :id")
                .param("id", id)
                .param("now", Jdbc.ts(now))
                .param("expires", Jdbc.ts(expiresAt))
                .update();
    }

    public void revoke(UUID id, Instant now) {
        jdbc.sql("UPDATE user_session SET revoked_at = :now WHERE id = :id AND revoked_at IS NULL")
                .param("id", id)
                .param("now", Jdbc.ts(now))
                .update();
    }

    /** UC-24: signs a device out from another device; that device removes its local data (reason REMOTE). */
    public boolean revokeRemotely(UUID id, UUID userId, Instant now) {
        return jdbc.sql("""
                UPDATE user_session SET revoked_at = :now, revoked_reason = 'REMOTE'
                 WHERE id = :id AND user_id = :user AND revoked_at IS NULL
                """)
                .param("id", id)
                .param("user", userId)
                .param("now", Jdbc.ts(now))
                .update() > 0;
    }

    /** Whether the session of this token hash was ended from another device (UC-24 step 4). */
    public boolean signedOutRemotely(String hash) {
        return jdbc.sql("SELECT revoked_reason FROM user_session WHERE token_hash = :hash")
                .param("hash", hash)
                .query(String.class)
                .optional()
                .map("REMOTE"::equals)
                .orElse(false);
    }

    /** FR-82: a device of the user, as the device list shows it. */
    public record Device(UUID id, String deviceName, String platform, Instant createdAt, Instant lastSeenAt,
            Instant lastSyncedAt) {
    }

    /** FR-82: the devices on which the user is logged in (active sessions), the most recently used first. */
    public java.util.List<Device> activeDevices(UUID userId, Instant now) {
        return jdbc.sql("""
                SELECT id, device_name, platform, created_at, last_seen_at, last_synced_at FROM user_session
                 WHERE user_id = :user AND revoked_at IS NULL AND expires_at > :now
                 ORDER BY COALESCE(last_synced_at, last_seen_at) DESC, created_at DESC
                """)
                .param("user", userId)
                .param("now", Jdbc.ts(now))
                .query((rs, row) -> new Device(rs.getObject("id", UUID.class), rs.getString("device_name"),
                        rs.getString("platform"), Jdbc.instant(rs, "created_at"), Jdbc.instant(rs, "last_seen_at"),
                        Jdbc.instant(rs, "last_synced_at")))
                .list();
    }

    /** Revokes all sessions of a user except the given one (null: all). */
    public void revokeAllOfUser(UUID userId, UUID except, Instant now) {
        jdbc.sql("""
                UPDATE user_session SET revoked_at = :now
                 WHERE user_id = :user AND revoked_at IS NULL AND (CAST(:except AS UUID) IS NULL OR id <> :except)
                """)
                .param("user", userId)
                .param("except", except)
                .param("now", Jdbc.ts(now))
                .update();
    }

    private static UserSession map(ResultSet rs, int row) throws SQLException {
        return new UserSession(
                rs.getObject("id", UUID.class),
                rs.getObject("user_id", UUID.class),
                rs.getObject("library_id", UUID.class),
                rs.getString("token_hash"),
                rs.getString("device_name"),
                rs.getString("platform"),
                Jdbc.instant(rs, "created_at"),
                Jdbc.instant(rs, "last_seen_at"),
                Jdbc.instant(rs, "expires_at"),
                Jdbc.instant(rs, "revoked_at"),
                rs.getString("role"),
                rs.getObject("patron_id", UUID.class));
    }
}
