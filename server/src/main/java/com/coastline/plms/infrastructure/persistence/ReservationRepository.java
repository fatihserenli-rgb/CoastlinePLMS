package com.coastline.plms.infrastructure.persistence;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.reservation.Reservation;
import com.coastline.plms.domain.reservation.ReservationStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores reservations (table reservation). */
@Repository
public class ReservationRepository {

    private final JdbcClient jdbc;

    public ReservationRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(Reservation r) {
        jdbc.sql("""
                INSERT INTO reservation (id, library_id, media_item_id, patron_id, request_date, requested_at, status,
                    copy_id, hold_expiry_date, closed_date, created_at, updated_at, version)
                VALUES (:id, :lib, :item, :patron, :requestDate, :requestedAt, :status, :copy, :expiry, :closed,
                    :created, :updated, :version)
                """)
                .param("id", r.id())
                .param("lib", r.libraryId())
                .param("item", r.mediaItemId())
                .param("patron", r.patronId())
                .param("requestDate", Date.valueOf(r.requestDate()))
                .param("requestedAt", Jdbc.ts(r.requestedAt()))
                .param("status", r.status().name())
                .param("copy", r.copyId())
                .param("expiry", date(r.holdExpiryDate()))
                .param("closed", date(r.closedDate()))
                .param("created", Jdbc.ts(r.createdAt()))
                .param("updated", Jdbc.ts(r.updatedAt()))
                .param("version", r.version())
                .update();
    }

    public void update(Reservation r) {
        jdbc.sql("""
                UPDATE reservation SET status = :status, copy_id = :copy, hold_expiry_date = :expiry,
                    closed_date = :closed, updated_at = :updated, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", r.id())
                .param("lib", r.libraryId())
                .param("status", r.status().name())
                .param("copy", r.copyId())
                .param("expiry", date(r.holdExpiryDate()))
                .param("closed", date(r.closedDate()))
                .param("updated", Jdbc.ts(r.updatedAt()))
                .param("version", r.version())
                .update();
    }

    public Optional<Reservation> find(UUID libraryId, UUID id) {
        return jdbc.sql("SELECT * FROM reservation WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query(ReservationRepository::map)
                .optional();
    }

    /**
     * The reservation queue of an item (FR-36): the Waiting reservations, first come first. A Waiting reservation is
     * never changed, so its version is the order in which the server received it (for equal request times).
     */
    public List<Reservation> waitingFor(UUID libraryId, UUID mediaItemId) {
        return jdbc.sql("""
                SELECT * FROM reservation WHERE library_id = :lib AND media_item_id = :item AND status = 'WAITING'
                 ORDER BY requested_at, version
                """)
                .param("lib", libraryId)
                .param("item", mediaItemId)
                .query(ReservationRepository::map)
                .list();
    }

    /** Waiting and Ready reservations of an item. */
    public List<Reservation> openFor(UUID libraryId, UUID mediaItemId) {
        return jdbc.sql("""
                SELECT * FROM reservation WHERE library_id = :lib AND media_item_id = :item
                   AND status IN ('WAITING', 'READY')
                 ORDER BY requested_at, version
                """)
                .param("lib", libraryId)
                .param("item", mediaItemId)
                .query(ReservationRepository::map)
                .list();
    }

    /** The Waiting or Ready reservation of a patron for an item (at most one, FR-37). */
    public Optional<Reservation> openOf(UUID libraryId, UUID patronId, UUID mediaItemId) {
        return jdbc.sql("""
                SELECT * FROM reservation WHERE library_id = :lib AND patron_id = :patron AND media_item_id = :item
                   AND status IN ('WAITING', 'READY')
                """)
                .param("lib", libraryId)
                .param("patron", patronId)
                .param("item", mediaItemId)
                .query(ReservationRepository::map)
                .optional();
    }

    public List<Reservation> openOfPatron(UUID libraryId, UUID patronId) {
        return jdbc.sql("""
                SELECT * FROM reservation WHERE library_id = :lib AND patron_id = :patron
                   AND status IN ('WAITING', 'READY')
                 ORDER BY requested_at
                """)
                .param("lib", libraryId)
                .param("patron", patronId)
                .query(ReservationRepository::map)
                .list();
    }

    /** The Ready reservation for which the copy is held. */
    public Optional<Reservation> readyForCopy(UUID libraryId, UUID copyId) {
        return jdbc.sql("SELECT * FROM reservation WHERE library_id = :lib AND copy_id = :copy AND status = 'READY'")
                .param("lib", libraryId)
                .param("copy", copyId)
                .query(ReservationRepository::map)
                .optional();
    }

    /** FR-39: Ready reservations whose hold expiry date is before {@code today}. */
    public List<Reservation> holdsExpiredBefore(UUID libraryId, LocalDate today) {
        return jdbc.sql("""
                SELECT * FROM reservation WHERE library_id = :lib AND status = 'READY' AND hold_expiry_date < :today
                 ORDER BY hold_expiry_date, requested_at
                """)
                .param("lib", libraryId)
                .param("today", Date.valueOf(today))
                .query(ReservationRepository::map)
                .list();
    }

    public List<Reservation> changedSince(UUID libraryId, long since, long upTo, int limit) {
        return jdbc.sql("""
                SELECT * FROM reservation WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(ReservationRepository::map)
                .list();
    }

    private static Date date(LocalDate d) {
        return d == null ? null : Date.valueOf(d);
    }

    private static LocalDate date(ResultSet rs, String column) throws SQLException {
        Date d = rs.getDate(column);
        return d == null ? null : d.toLocalDate();
    }

    private static Reservation map(ResultSet rs, int row) throws SQLException {
        return new Reservation(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                rs.getObject("media_item_id", UUID.class), rs.getObject("patron_id", UUID.class),
                date(rs, "request_date"), Jdbc.instant(rs, "requested_at"),
                ReservationStatus.valueOf(rs.getString("status")), rs.getObject("copy_id", UUID.class),
                date(rs, "hold_expiry_date"), date(rs, "closed_date"), Jdbc.instant(rs, "created_at"),
                Jdbc.instant(rs, "updated_at"), rs.getLong("version"));
    }
}
