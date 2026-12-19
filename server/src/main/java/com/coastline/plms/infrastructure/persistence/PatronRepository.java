package com.coastline.plms.infrastructure.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.patron.PatronData;
import com.coastline.plms.domain.patron.PatronStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores patrons (table patron). */
@Repository
public class PatronRepository {

    private final JdbcClient jdbc;

    public PatronRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(Patron p) {
        jdbc.sql("""
                INSERT INTO patron (id, library_id, name, email, phone, status, registration_date, created_at,
                    updated_at, version)
                VALUES (:id, :lib, :name, :email, :phone, :status, :registered, :created, :updated, :version)
                """)
                .param("id", p.id())
                .param("lib", p.libraryId())
                .param("name", p.data().name())
                .param("email", p.data().email())
                .param("phone", p.data().phone())
                .param("status", p.status().name())
                .param("registered", java.sql.Date.valueOf(p.registrationDate()))
                .param("created", Jdbc.ts(p.createdAt()))
                .param("updated", Jdbc.ts(p.updatedAt()))
                .param("version", p.version())
                .update();
    }

    public void update(Patron p) {
        jdbc.sql("""
                UPDATE patron SET name = :name, email = :email, phone = :phone, status = :status,
                    updated_at = :updated, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", p.id())
                .param("lib", p.libraryId())
                .param("name", p.data().name())
                .param("email", p.data().email())
                .param("phone", p.data().phone())
                .param("status", p.status().name())
                .param("updated", Jdbc.ts(p.updatedAt()))
                .param("version", p.version())
                .update();
    }

    /**
     * NFR-26: the name of the patron is replaced in the texts of the library that mention it (history of the copies,
     * notifications, answers to refused changes); changed rows get a new version, so that the devices get them.
     */
    public void scrubName(UUID libraryId, UUID patronId, String name, String replacement) {
        jdbc.sql("""
                UPDATE copy_event SET description = replace(description, :name, :anon), version = nextval('change_seq')
                 WHERE library_id = :lib AND position(:name in description) > 0
                """)
                .param("lib", libraryId).param("name", name).param("anon", replacement).update();
        jdbc.sql("""
                UPDATE notification SET message = replace(message, :name, :anon), email_to = NULL,
                    version = nextval('change_seq')
                 WHERE library_id = :lib AND (patron_id = :patron OR position(:name in message) > 0)
                """)
                .param("lib", libraryId).param("patron", patronId).param("name", name).param("anon", replacement)
                .update();
        jdbc.sql("""
                UPDATE processed_command SET error_text = replace(error_text, :name, :anon)
                 WHERE library_id = :lib AND position(:name in error_text) > 0
                """)
                .param("lib", libraryId).param("name", name).param("anon", replacement).update();
    }

    public void markErased(UUID libraryId, UUID id, java.time.LocalDate on) {
        jdbc.sql("UPDATE patron SET erased_on = :on WHERE id = :id AND library_id = :lib")
                .param("id", id).param("lib", libraryId).param("on", java.sql.Date.valueOf(on)).update();
    }

    public Optional<Patron> find(UUID libraryId, UUID id) {
        return jdbc.sql("SELECT * FROM patron WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query(PatronRepository::map)
                .optional();
    }

    /** The patron with this (normalised) e-mail address, if any. */
    public Optional<Patron> findByEmail(UUID libraryId, String email) {
        return jdbc.sql("SELECT * FROM patron WHERE library_id = :lib AND email = :email")
                .param("lib", libraryId)
                .param("email", email)
                .query(PatronRepository::map)
                .optional();
    }

    public List<Patron> changedSince(UUID libraryId, long since, long upTo, int limit) {
        return jdbc.sql("""
                SELECT * FROM patron WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(PatronRepository::map)
                .list();
    }

    private static Patron map(ResultSet rs, int row) throws SQLException {
        return new Patron(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                new PatronData(rs.getString("name"), rs.getString("email"), rs.getString("phone")),
                PatronStatus.valueOf(rs.getString("status")), rs.getDate("registration_date").toLocalDate(),
                Jdbc.instant(rs, "created_at"), Jdbc.instant(rs, "updated_at"), rs.getLong("version"));
    }
}
