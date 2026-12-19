package com.coastline.plms.infrastructure.persistence;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Version numbers, the library lock and the record of processed commands. */
@Repository
public class SyncRepository {

    private final JdbcClient jdbc;

    public SyncRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Locks the library until the end of the transaction. All changes of a library are made under this lock, so
     * their versions grow in commit order (a device never misses a change when it asks for newer versions).
     *
     * @return the current version of the library
     */
    public long lockLibrary(UUID libraryId) {
        return jdbc.sql("SELECT version FROM library WHERE id = :id FOR UPDATE")
                .param("id", libraryId)
                .query(Long.class)
                .single();
    }

    public long nextVersion() {
        return jdbc.sql("SELECT nextval('change_seq')").query(Long.class).single();
    }

    public void setLibraryVersion(UUID libraryId, long version) {
        jdbc.sql("UPDATE library SET version = :v WHERE id = :id AND version < :v")
                .param("id", libraryId)
                .param("v", version)
                .update();
    }

    /** FR-68: the data of the library was replaced by a restore when this number grows. */
    public int libraryEpoch(UUID libraryId) {
        return jdbc.sql("SELECT data_epoch FROM library WHERE id = :id").param("id", libraryId).query(Integer.class)
                .single();
    }

    public void nextEpoch(UUID libraryId) {
        jdbc.sql("UPDATE library SET data_epoch = data_epoch + 1 WHERE id = :id").param("id", libraryId).update();
    }

    public long libraryVersion(UUID libraryId) {
        return jdbc.sql("SELECT version FROM library WHERE id = :id").param("id", libraryId).query(Long.class).single();
    }

    /** {@code details}: both versions of a CONFLICT as JSON (FR-81). */
    public record ProcessedCommand(UUID commandId, UUID libraryId, String status, String errorCode, String errorText,
            String errorHint, String details) {
    }

    public Optional<ProcessedCommand> findProcessed(UUID commandId) {
        return jdbc.sql("SELECT * FROM processed_command WHERE command_id = :id")
                .param("id", commandId)
                .query((rs, n) -> new ProcessedCommand(rs.getObject("command_id", UUID.class),
                        rs.getObject("library_id", UUID.class), rs.getString("status"), rs.getString("error_code"),
                        rs.getString("error_text"), rs.getString("error_hint"), rs.getString("details")))
                .optional();
    }

    public void insertProcessed(UUID commandId, UUID libraryId, UUID sessionId, String type, String status,
            String errorCode, String errorText, String errorHint, Instant now) {
        insertProcessed(commandId, libraryId, sessionId, type, status, errorCode, errorText, errorHint, null, now);
    }

    public void insertProcessed(UUID commandId, UUID libraryId, UUID sessionId, String type, String status,
            String errorCode, String errorText, String errorHint, String details, Instant now) {
        jdbc.sql("""
                INSERT INTO processed_command (command_id, library_id, session_id, command_type, status, error_code,
                    error_text, error_hint, details, processed_at)
                VALUES (:id, :lib, :session, :type, :status, :code, :text, :hint, :details, :now)
                ON CONFLICT (command_id) DO NOTHING
                """)
                .param("id", commandId)
                .param("lib", libraryId)
                .param("session", sessionId)
                .param("type", type)
                .param("status", status)
                .param("details", details)
                .param("code", errorCode)
                .param("text", errorText)
                .param("hint", errorHint)
                .param("now", Jdbc.ts(now))
                .update();
    }

    /** Device.lastSyncedOn (FR-82). */
    public void markSessionSynced(UUID sessionId, Instant now) {
        jdbc.sql("UPDATE user_session SET last_synced_at = :now WHERE id = :id")
                .param("id", sessionId)
                .param("now", Jdbc.ts(now))
                .update();
    }
}
