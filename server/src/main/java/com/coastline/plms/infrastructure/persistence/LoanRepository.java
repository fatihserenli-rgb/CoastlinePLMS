package com.coastline.plms.infrastructure.persistence;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanTerms;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores loans (table loan). */
@Repository
public class LoanRepository {

    private final JdbcClient jdbc;

    public LoanRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(Loan l) {
        jdbc.sql("""
                INSERT INTO loan (id, library_id, copy_id, media_item_id, patron_id, loan_date, due_date, return_date,
                    renewal_count, lost, loan_period_days, max_renewals, daily_fine_rate, grace_period_days,
                    max_fine_per_loan, created_at, updated_at, version)
                VALUES (:id, :lib, :copy, :item, :patron, :loanDate, :dueDate, :returnDate, :renewals, :lost,
                    :period, :maxRenewals, :rate, :grace, :maxFine, :created, :updated, :version)
                """)
                .param("id", l.id())
                .param("lib", l.libraryId())
                .param("copy", l.copyId())
                .param("item", l.mediaItemId())
                .param("patron", l.patronId())
                .param("loanDate", Date.valueOf(l.loanDate()))
                .param("dueDate", Date.valueOf(l.dueDate()))
                .param("returnDate", l.returnDate() == null ? null : Date.valueOf(l.returnDate()))
                .param("renewals", l.renewalCount())
                .param("lost", l.lost())
                .param("period", l.terms().loanPeriodDays())
                .param("maxRenewals", l.terms().maxRenewals())
                .param("rate", l.terms().dailyFineRate())
                .param("grace", l.terms().gracePeriodDays())
                .param("maxFine", l.terms().maxFinePerLoan())
                .param("created", Jdbc.ts(l.createdAt()))
                .param("updated", Jdbc.ts(l.updatedAt()))
                .param("version", l.version())
                .update();
    }

    /** Return, loss and renewal change only these fields; the policy copy stays as it was (decision 4). */
    public void update(Loan l) {
        jdbc.sql("""
                UPDATE loan SET due_date = :dueDate, return_date = :returnDate, renewal_count = :renewals,
                    lost = :lost, updated_at = :updated, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", l.id())
                .param("lib", l.libraryId())
                .param("dueDate", Date.valueOf(l.dueDate()))
                .param("returnDate", l.returnDate() == null ? null : Date.valueOf(l.returnDate()))
                .param("renewals", l.renewalCount())
                .param("lost", l.lost())
                .param("updated", Jdbc.ts(l.updatedAt()))
                .param("version", l.version())
                .update();
    }

    public Optional<Loan> find(UUID libraryId, UUID id) {
        return jdbc.sql("SELECT * FROM loan WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query(LoanRepository::map)
                .optional();
    }

    /** The loans of the patron that are not closed yet. */
    public List<Loan> activeOfPatron(UUID libraryId, UUID patronId) {
        return jdbc.sql("""
                SELECT * FROM loan WHERE library_id = :lib AND patron_id = :patron AND return_date IS NULL
                 ORDER BY due_date, loan_date
                """)
                .param("lib", libraryId)
                .param("patron", patronId)
                .query(LoanRepository::map)
                .list();
    }

    /** FR-50, FR-51: the active loans due on {@code date} or earlier. */
    public List<Loan> activeDueBy(UUID libraryId, java.time.LocalDate date) {
        return jdbc.sql("""
                SELECT * FROM loan WHERE library_id = :lib AND return_date IS NULL AND due_date <= :date
                 ORDER BY due_date
                """)
                .param("lib", libraryId)
                .param("date", Date.valueOf(date))
                .query(LoanRepository::map)
                .list();
    }

    public Optional<Loan> activeOfCopy(UUID libraryId, UUID copyId) {
        return jdbc.sql("SELECT * FROM loan WHERE library_id = :lib AND copy_id = :copy AND return_date IS NULL")
                .param("lib", libraryId)
                .param("copy", copyId)
                .query(LoanRepository::map)
                .optional();
    }

    /** A changed loan for the devices; a cancelled loan (FR-81) is removed there. */
    public record Changed(Loan loan, boolean cancelled) {
    }

    /**
     * FR-81: the loan is cancelled because the librarian kept the loan of another device for the same copy. It is
     * closed on its loan date (so it is no longer active) and marked, so that the devices remove it.
     */
    public void cancel(Loan l, java.time.Instant now, long version) {
        jdbc.sql("""
                UPDATE loan SET cancelled = TRUE, return_date = loan_date, updated_at = :now, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", l.id())
                .param("lib", l.libraryId())
                .param("now", Jdbc.ts(now))
                .param("version", version)
                .update();
    }

    public List<Changed> changedSince(UUID libraryId, long since, long upTo, int limit) {
        return jdbc.sql("""
                SELECT * FROM loan WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query((rs, row) -> new Changed(map(rs, row), rs.getBoolean("cancelled")))
                .list();
    }

    private static Loan map(ResultSet rs, int row) throws SQLException {
        Date returned = rs.getDate("return_date");
        return new Loan(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                rs.getObject("copy_id", UUID.class), rs.getObject("media_item_id", UUID.class),
                rs.getObject("patron_id", UUID.class), rs.getDate("loan_date").toLocalDate(),
                rs.getDate("due_date").toLocalDate(), returned == null ? null : returned.toLocalDate(),
                rs.getInt("renewal_count"), rs.getBoolean("lost"),
                new LoanTerms(rs.getInt("loan_period_days"), rs.getInt("max_renewals"),
                        rs.getBigDecimal("daily_fine_rate"), rs.getInt("grace_period_days"),
                        rs.getBigDecimal("max_fine_per_loan")),
                Jdbc.instant(rs, "created_at"), Jdbc.instant(rs, "updated_at"), rs.getLong("version"));
    }
}
