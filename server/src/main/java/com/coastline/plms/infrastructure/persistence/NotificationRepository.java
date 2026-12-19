package com.coastline.plms.infrastructure.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.domain.notification.Notification;
import com.coastline.plms.domain.notification.NotificationType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores notifications (table notification). */
@Repository
public class NotificationRepository {

    private final JdbcClient jdbc;

    public NotificationRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** @return false if a notification with the same key exists already (nothing is stored) */
    public boolean insert(Notification n) {
        return jdbc.sql("""
                INSERT INTO notification (id, library_id, type, message, created_on, is_read, dedup_key, loan_id,
                    reservation_id, media_item_id, patron_id, email_status, email_to, email_error, version)
                VALUES (:id, :lib, :type, :message, :created, :read, :key, :loan, :reservation, :item, :patron,
                    :emailStatus, :emailTo, :emailError, :version)
                ON CONFLICT (library_id, dedup_key) DO NOTHING
                """)
                .param("id", n.id())
                .param("lib", n.libraryId())
                .param("type", n.type().name())
                .param("message", n.message())
                .param("created", Jdbc.ts(n.createdOn()))
                .param("read", n.read())
                .param("key", n.dedupKey())
                .param("loan", n.loanId())
                .param("reservation", n.reservationId())
                .param("item", n.mediaItemId())
                .param("patron", n.patronId())
                .param("emailStatus", n.emailStatus())
                .param("emailTo", n.emailTo())
                .param("emailError", n.emailError())
                .param("version", n.version())
                .update() == 1;
    }

    /** The keys of {@code keys} that exist already. */
    public Set<String> existingKeys(UUID libraryId, Collection<String> keys) {
        if (keys.isEmpty()) {
            return Set.of();
        }
        return new HashSet<>(jdbc.sql("SELECT dedup_key FROM notification WHERE library_id = :lib AND dedup_key IN (:keys)")
                .param("lib", libraryId)
                .param("keys", keys)
                .query(String.class)
                .list());
    }

    /** FR-53: marks the notifications as read; returns how many were unread. */
    public int markRead(UUID libraryId, Collection<UUID> ids, long version) {
        if (ids.isEmpty()) {
            return 0;
        }
        return jdbc.sql("""
                UPDATE notification SET is_read = TRUE, version = :version
                 WHERE library_id = :lib AND id IN (:ids) AND NOT is_read
                """)
                .param("lib", libraryId)
                .param("ids", ids)
                .param("version", version)
                .update();
    }

    /** UC-16 step 5 and 5a: the result of the reminder e-mail. */
    public void recordEmail(UUID libraryId, UUID id, String status, String to, String error, long version) {
        jdbc.sql("""
                UPDATE notification SET email_status = :status, email_to = :to, email_error = :error, version = :version
                 WHERE library_id = :lib AND id = :id
                """)
                .param("lib", libraryId)
                .param("id", id)
                .param("status", status)
                .param("to", to)
                .param("error", error)
                .param("version", version)
                .update();
    }

    public Optional<Notification> find(UUID libraryId, UUID id) {
        return jdbc.sql("SELECT * FROM notification WHERE library_id = :lib AND id = :id")
                .param("lib", libraryId)
                .param("id", id)
                .query(NotificationRepository::map)
                .optional();
    }

    public long count(UUID libraryId) {
        return jdbc.sql("SELECT count(*) FROM notification WHERE library_id = :lib").param("lib", libraryId)
                .query(Long.class).single();
    }

    public List<Notification> changedSince(UUID libraryId, long since, long upTo, int limit) {
        return jdbc.sql("""
                SELECT * FROM notification WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(NotificationRepository::map)
                .list();
    }

    private static Notification map(ResultSet rs, int row) throws SQLException {
        return new Notification(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                NotificationType.valueOf(rs.getString("type")), rs.getString("message"),
                Jdbc.instant(rs, "created_on"), rs.getBoolean("is_read"), rs.getString("dedup_key"),
                rs.getObject("loan_id", UUID.class), rs.getObject("reservation_id", UUID.class),
                rs.getObject("media_item_id", UUID.class), rs.getObject("patron_id", UUID.class),
                rs.getString("email_status"), rs.getString("email_to"), rs.getString("email_error"),
                rs.getLong("version"));
    }
}
