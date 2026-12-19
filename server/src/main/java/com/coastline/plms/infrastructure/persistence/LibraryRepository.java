package com.coastline.plms.infrastructure.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.library.Library;
import com.coastline.plms.domain.library.LibraryPolicy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores libraries, their policy and their members (tables library, library_policy, library_member). */
@Repository
public class LibraryRepository {

    private final JdbcClient jdbc;

    public LibraryRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Creates the library with its policy; {@code version} is the synchronisation version of the policy. */
    public void insert(Library library, LibraryPolicy policy, long version) {
        jdbc.sql("INSERT INTO library (id, name, created_at, version) VALUES (:id, :name, :created, :version)")
                .param("id", library.id())
                .param("name", library.name())
                .param("created", Jdbc.ts(library.createdAt()))
                .param("version", version)
                .update();
        jdbc.sql("""
                INSERT INTO library_policy (library_id, loan_period_days, max_renewals, borrowing_limit,
                    daily_fine_rate, grace_period_days, max_fine_per_loan, blocking_threshold, hold_period_days,
                    reminder_days, reading_reminder_days, updated_at, version)
                VALUES (:lib, :loan, :renewals, :limit, :rate, :grace, :maxFine, :threshold, :hold, :reminder,
                    :reading, :updated, :version)
                """)
                .param("lib", library.id())
                .param("loan", policy.loanPeriodDays())
                .param("renewals", policy.maxRenewals())
                .param("limit", policy.borrowingLimit())
                .param("rate", policy.dailyFineRate())
                .param("grace", policy.gracePeriodDays())
                .param("maxFine", policy.maxFinePerLoan())
                .param("threshold", policy.blockingThreshold())
                .param("hold", policy.holdPeriodDays())
                .param("reminder", policy.reminderDays())
                .param("reading", policy.readingReminderDays())
                .param("updated", Jdbc.ts(library.createdAt()))
                .param("version", version)
                .update();
    }

    public void addMember(UUID libraryId, UUID userId, String role) {
        jdbc.sql("INSERT INTO library_member (library_id, user_id, role) VALUES (:lib, :user, :role)")
                .param("lib", libraryId)
                .param("user", userId)
                .param("role", role)
                .update();
    }

    /** FR-8: the library and the patron of a patron login. */
    public record PatronMembership(UUID libraryId, UUID patronId) {
    }

    public Optional<PatronMembership> patronMembership(UUID userId) {
        return jdbc.sql("""
                SELECT library_id, patron_id FROM library_member
                 WHERE user_id = :user AND role = 'PATRON' AND patron_id IS NOT NULL
                """)
                .param("user", userId)
                .query((rs, n) -> new PatronMembership(rs.getObject("library_id", UUID.class),
                        rs.getObject("patron_id", UUID.class)))
                .optional();
    }

    public void addPatronMember(UUID libraryId, UUID userId, UUID patronId) {
        jdbc.sql("""
                INSERT INTO library_member (library_id, user_id, role, patron_id) VALUES (:lib, :user, 'PATRON', :patron)
                """)
                .param("lib", libraryId).param("user", userId).param("patron", patronId).update();
    }

    /** The login (user) of a patron, if the patron was invited. */
    public Optional<UUID> patronUser(UUID libraryId, UUID patronId) {
        return jdbc.sql("""
                SELECT user_id FROM library_member WHERE library_id = :lib AND patron_id = :patron AND role = 'PATRON'
                """)
                .param("lib", libraryId).param("patron", patronId).query(UUID.class).optional();
    }

    /** NFR-26, FR-8: the logins of one patron (or of all patrons, patronId null) of the library are deleted. */
    public void deletePatronLogins(UUID libraryId, UUID patronId) {
        jdbc.sql("""
                DELETE FROM user_account WHERE id IN (SELECT user_id FROM library_member
                 WHERE library_id = :lib AND role = 'PATRON' AND (CAST(:patron AS UUID) IS NULL OR patron_id = :patron))
                """)
                .param("lib", libraryId).param("patron", patronId).update();
    }

    /** FR-8: whether patrons may log in. */
    public boolean patronSelfService(UUID libraryId) {
        return jdbc.sql("SELECT patron_self_service FROM library WHERE id = :id").param("id", libraryId)
                .query(Boolean.class).optional().orElse(false);
    }

    public void setPatronSelfService(UUID libraryId, boolean on) {
        jdbc.sql("UPDATE library SET patron_self_service = :on WHERE id = :id").param("id", libraryId)
                .param("on", on).update();
    }

    /** The library in which the user is the librarian. */
    public Optional<Library> findOwnedBy(UUID userId) {
        return jdbc.sql("""
                SELECT l.* FROM library l JOIN library_member m ON m.library_id = l.id
                 WHERE m.user_id = :user AND m.role = 'LIBRARIAN'
                """)
                .param("user", userId)
                .query((rs, n) -> new Library(rs.getObject("id", UUID.class), rs.getString("name"),
                        Jdbc.instant(rs, "created_at")))
                .optional();
    }

    /** NFR-26: the library with all its data (every table refers to it with ON DELETE CASCADE). */
    public void delete(UUID id) {
        jdbc.sql("DELETE FROM library WHERE id = :id").param("id", id).update();
    }

    public Optional<Library> findById(UUID id) {
        return jdbc.sql("SELECT * FROM library WHERE id = :id")
                .param("id", id)
                .query((rs, n) -> new Library(rs.getObject("id", UUID.class), rs.getString("name"),
                        Jdbc.instant(rs, "created_at")))
                .optional();
    }

    public Optional<LibraryPolicy> findPolicy(UUID libraryId) {
        return jdbc.sql("SELECT * FROM library_policy WHERE library_id = :lib")
                .param("lib", libraryId)
                .query((rs, n) -> mapPolicy(rs))
                .optional();
    }

    /** UC-18: stores the new policy with a new synchronisation version. */
    public void updatePolicy(UUID libraryId, LibraryPolicy policy, long version, java.time.Instant now) {
        jdbc.sql("""
                UPDATE library_policy SET loan_period_days = :loan, max_renewals = :renewals,
                    borrowing_limit = :limit, daily_fine_rate = :rate, grace_period_days = :grace,
                    max_fine_per_loan = :maxFine, blocking_threshold = :threshold, hold_period_days = :hold,
                    reminder_days = :reminder, reading_reminder_days = :reading, updated_at = :updated,
                    version = :version
                 WHERE library_id = :lib
                """)
                .param("lib", libraryId)
                .param("loan", policy.loanPeriodDays())
                .param("renewals", policy.maxRenewals())
                .param("limit", policy.borrowingLimit())
                .param("rate", policy.dailyFineRate())
                .param("grace", policy.gracePeriodDays())
                .param("maxFine", policy.maxFinePerLoan())
                .param("threshold", policy.blockingThreshold())
                .param("hold", policy.holdPeriodDays())
                .param("reminder", policy.reminderDays())
                .param("reading", policy.readingReminderDays())
                .param("updated", Jdbc.ts(now))
                .param("version", version)
                .update();
    }

    public record VersionedPolicy(UUID libraryId, LibraryPolicy policy, long version) {
    }

    /** The policy, if it changed after {@code since} (synchronisation, UC-23). */
    public Optional<VersionedPolicy> policyChangedSince(UUID libraryId, long since, long upTo) {
        return jdbc.sql("""
                SELECT * FROM library_policy WHERE library_id = :lib AND version > :since AND version <= :upTo
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .query((rs, n) -> new VersionedPolicy(libraryId, mapPolicy(rs), rs.getLong("version")))
                .optional();
    }

    private static LibraryPolicy mapPolicy(ResultSet rs) throws SQLException {
        return new LibraryPolicy(
                rs.getInt("loan_period_days"),
                rs.getInt("max_renewals"),
                rs.getInt("borrowing_limit"),
                rs.getBigDecimal("daily_fine_rate"),
                rs.getInt("grace_period_days"),
                rs.getBigDecimal("max_fine_per_loan"),
                rs.getBigDecimal("blocking_threshold"),
                rs.getInt("hold_period_days"),
                rs.getInt("reminder_days"),
                rs.getInt("reading_reminder_days"));
    }

    // ------------------------------------------------------------------ notifications (step 9)

    /** All libraries, for the hourly check (FR-49). */
    public java.util.List<UUID> allIds() {
        return jdbc.sql("SELECT id FROM library ORDER BY created_at").query(UUID.class).list();
    }

    /** FR-54: whether reminders are e-mailed to the patrons. */
    public boolean emailReminders(UUID libraryId) {
        return jdbc.sql("SELECT email_reminders FROM library WHERE id = :id")
                .param("id", libraryId)
                .query(Boolean.class)
                .optional()
                .orElse(false);
    }

    public void setEmailReminders(UUID libraryId, boolean on) {
        jdbc.sql("UPDATE library SET email_reminders = :on WHERE id = :id").param("id", libraryId).param("on", on)
                .update();
    }

    /** FR-74: whether reading reminders are issued (on by default). */
    public boolean readingReminders(UUID libraryId) {
        return jdbc.sql("SELECT reading_reminders FROM library WHERE id = :id")
                .param("id", libraryId)
                .query(Boolean.class)
                .optional()
                .orElse(false);
    }

    public void setReadingReminders(UUID libraryId, boolean on) {
        jdbc.sql("UPDATE library SET reading_reminders = :on WHERE id = :id").param("id", libraryId).param("on", on)
                .update();
    }

    // ------------------------------------------------------------------ developer clock (step 7)

    /** How far the date of the library is moved by the developer clock (0 = real time). */
    public long clockOffsetSeconds(UUID libraryId) {
        return jdbc.sql("SELECT clock_offset_seconds FROM library WHERE id = :id")
                .param("id", libraryId)
                .query(Long.class)
                .optional()
                .orElse(0L);
    }

    public void setClockOffset(UUID libraryId, long seconds, long version) {
        jdbc.sql("UPDATE library SET clock_offset_seconds = :seconds, clock_version = :version WHERE id = :id")
                .param("id", libraryId)
                .param("seconds", seconds)
                .param("version", version)
                .update();
    }

    public record VersionedClock(long offsetSeconds, long version) {
    }

    /** The clock offset, if it changed after {@code since} (synchronisation, UC-23). */
    public Optional<VersionedClock> clockChangedSince(UUID libraryId, long since, long upTo) {
        return jdbc.sql("""
                SELECT clock_offset_seconds, clock_version FROM library
                 WHERE id = :lib AND clock_version > :since AND clock_version <= :upTo
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .query((rs, n) -> new VersionedClock(rs.getLong("clock_offset_seconds"), rs.getLong("clock_version")))
                .optional();
    }

    // ------------------------------------------------------------------ API keys of the online services (NFR-20)

    public record ApiKeys(String omdb, String googleBooks) {
    }

    public ApiKeys apiKeys(UUID libraryId) {
        return jdbc.sql("SELECT omdb_api_key, google_books_api_key FROM library WHERE id = :id")
                .param("id", libraryId)
                .query((rs, n) -> new ApiKeys(rs.getString("omdb_api_key"), rs.getString("google_books_api_key")))
                .optional()
                .orElse(new ApiKeys(null, null));
    }

    public void saveOmdbKey(UUID libraryId, String key) {
        jdbc.sql("UPDATE library SET omdb_api_key = :key WHERE id = :id").param("id", libraryId).param("key", key)
                .update();
    }

    public void saveGoogleBooksKey(UUID libraryId, String key) {
        jdbc.sql("UPDATE library SET google_books_api_key = :key WHERE id = :id").param("id", libraryId)
                .param("key", key).update();
    }
}
