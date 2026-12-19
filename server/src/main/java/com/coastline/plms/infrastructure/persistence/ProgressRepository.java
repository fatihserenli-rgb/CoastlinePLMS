package com.coastline.plms.infrastructure.persistence;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.progress.Progress;
import com.coastline.plms.domain.progress.ProgressStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores the progress of the media items and their sessions (tables progress, progress_session). */
@Repository
public class ProgressRepository {

    private final JdbcClient jdbc;

    public ProgressRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Inserts or updates the progress row (not the sessions). */
    public void save(Progress p) {
        jdbc.sql("""
                INSERT INTO progress (media_item_id, library_id, status, current_position, round, review, started_on,
                    completed_on, last_session_on, created_at, updated_at, version)
                VALUES (:item, :lib, :status, :position, :round, :review, :started, :completed, :last, :created,
                    :updated, :version)
                ON CONFLICT (media_item_id) DO UPDATE SET status = :status, current_position = :position,
                    round = :round, review = :review, started_on = :started, completed_on = :completed,
                    last_session_on = :last, updated_at = :updated, version = :version
                """)
                .param("item", p.mediaItemId())
                .param("lib", p.libraryId())
                .param("status", p.status().name())
                .param("position", p.currentPosition())
                .param("round", p.round())
                .param("review", p.review())
                .param("started", date(p.startedOn()))
                .param("completed", date(p.completedOn()))
                .param("last", date(p.lastSessionOn()))
                .param("created", Jdbc.ts(p.createdAt()))
                .param("updated", Jdbc.ts(p.updatedAt()))
                .param("version", p.version())
                .update();
    }

    public void insertSession(UUID mediaItemId, Progress.Session s) {
        jdbc.sql("""
                INSERT INTO progress_session (id, media_item_id, round, session_date, amount, position_after,
                    sections, duration_minutes, created_at)
                VALUES (:id, :item, :round, :date, :amount, :after, :sections, :duration, :created)
                """)
                .param("id", s.id())
                .param("item", mediaItemId)
                .param("round", s.round())
                .param("date", Date.valueOf(s.date()))
                .param("amount", s.amount())
                .param("after", s.positionAfter())
                .param("sections", s.sections())
                .param("duration", s.durationMinutes())
                .param("created", Jdbc.ts(s.createdAt()))
                .update();
    }

    public void deleteSession(UUID mediaItemId, UUID sessionId) {
        jdbc.sql("DELETE FROM progress_session WHERE id = :id AND media_item_id = :item")
                .param("id", sessionId)
                .param("item", mediaItemId)
                .update();
    }

    /** The position after each session of a round is written again (after a session was deleted). */
    public void updatePositionAfter(UUID sessionId, int positionAfter) {
        jdbc.sql("UPDATE progress_session SET position_after = :after WHERE id = :id")
                .param("id", sessionId)
                .param("after", positionAfter)
                .update();
    }

    public boolean sessionExists(UUID sessionId) {
        return jdbc.sql("SELECT count(*) FROM progress_session WHERE id = :id").param("id", sessionId)
                .query(Long.class).single() > 0;
    }

    public Optional<Progress> find(UUID libraryId, UUID mediaItemId) {
        return withSessions(jdbc.sql("SELECT * FROM progress WHERE media_item_id = :item AND library_id = :lib")
                .param("item", mediaItemId)
                .param("lib", libraryId)
                .query(ProgressRepository::map)
                .list()).stream().findFirst();
    }

    /** One reminder candidate of FR-74: an InProgress item of the catalog without a session since the given day. */
    public record Idle(UUID mediaItemId, int round, LocalDate lastSessionOn) {
    }

    /** FR-74: InProgress items (not removed from the catalog) whose last session was on or before {@code day}. */
    public List<Idle> idleSince(UUID libraryId, LocalDate day) {
        return jdbc.sql("""
                SELECT p.media_item_id, p.round, p.last_session_on FROM progress p
                  JOIN media_item m ON m.id = p.media_item_id
                 WHERE p.library_id = :lib AND p.status = 'IN_PROGRESS' AND m.deleted_at IS NULL
                   AND p.last_session_on <= :day
                """)
                .param("lib", libraryId)
                .param("day", Date.valueOf(day))
                .query((rs, row) -> new Idle(rs.getObject("media_item_id", UUID.class), rs.getInt("round"),
                        rs.getDate("last_session_on").toLocalDate()))
                .list();
    }

    public List<Progress> changedSince(UUID libraryId, long since, long upTo, int limit) {
        return withSessions(jdbc.sql("""
                SELECT * FROM progress WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(ProgressRepository::map)
                .list());
    }

    private List<Progress> withSessions(List<Progress> rows) {
        if (rows.isEmpty()) {
            return rows;
        }
        Map<UUID, List<Progress.Session>> byItem = new HashMap<>();
        jdbc.sql("""
                SELECT * FROM progress_session WHERE media_item_id IN (:ids)
                 ORDER BY session_date, created_at, position_after
                """)
                .param("ids", rows.stream().map(Progress::mediaItemId).toList())
                .query((rs, row) -> {
                    Integer duration = rs.getObject("duration_minutes", Integer.class);
                    byItem.computeIfAbsent(rs.getObject("media_item_id", UUID.class), k -> new ArrayList<>())
                            .add(new Progress.Session(rs.getObject("id", UUID.class), rs.getInt("round"),
                                    rs.getDate("session_date").toLocalDate(), rs.getInt("amount"),
                                    rs.getInt("position_after"), rs.getString("sections"), duration,
                                    Jdbc.instant(rs, "created_at")));
                    return null;
                })
                .list();
        return rows.stream().map(p -> new Progress(p.mediaItemId(), p.libraryId(), p.status(), p.currentPosition(),
                p.round(), p.review(), p.startedOn(), p.completedOn(), p.lastSessionOn(),
                byItem.getOrDefault(p.mediaItemId(), List.of()), p.createdAt(), p.updatedAt(), p.version()))
                .toList();
    }

    private static Progress map(ResultSet rs, int row) throws SQLException {
        return new Progress(rs.getObject("media_item_id", UUID.class), rs.getObject("library_id", UUID.class),
                ProgressStatus.valueOf(rs.getString("status")), rs.getInt("current_position"), rs.getInt("round"),
                rs.getString("review"), localDate(rs, "started_on"), localDate(rs, "completed_on"),
                localDate(rs, "last_session_on"), List.of(), Jdbc.instant(rs, "created_at"),
                Jdbc.instant(rs, "updated_at"), rs.getLong("version"));
    }

    private static LocalDate localDate(ResultSet rs, String column) throws SQLException {
        Date d = rs.getDate(column);
        return d == null ? null : d.toLocalDate();
    }

    private static Date date(LocalDate d) {
        return d == null ? null : Date.valueOf(d);
    }
}
