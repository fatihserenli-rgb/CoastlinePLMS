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

import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.FineKind;
import com.coastline.plms.domain.fine.FineStatus;
import com.coastline.plms.domain.fine.Payment;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores fines and their payments (tables fine, payment). */
@Repository
public class FineRepository {

    private final JdbcClient jdbc;

    public FineRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(Fine f) {
        jdbc.sql("""
                INSERT INTO fine (id, library_id, patron_id, loan_id, kind, amount, outstanding_amount, issue_date,
                    status, waiver_reason, closed_date, created_at, updated_at, version)
                VALUES (:id, :lib, :patron, :loan, :kind, :amount, :outstanding, :issued, :status, :reason, :closed,
                    :created, :updated, :version)
                """)
                .param("id", f.id())
                .param("lib", f.libraryId())
                .param("patron", f.patronId())
                .param("loan", f.loanId())
                .param("kind", f.kind().name())
                .param("amount", f.amount())
                .param("outstanding", f.outstandingAmount())
                .param("issued", Date.valueOf(f.issueDate()))
                .param("status", f.status().name())
                .param("reason", f.waiverReason())
                .param("closed", date(f.closedDate()))
                .param("created", Jdbc.ts(f.createdAt()))
                .param("updated", Jdbc.ts(f.updatedAt()))
                .param("version", f.version())
                .update();
    }

    /** A payment or a waiver changes the outstanding amount, the status and the closing date. */
    public void update(Fine f) {
        jdbc.sql("""
                UPDATE fine SET outstanding_amount = :outstanding, status = :status, waiver_reason = :reason,
                    closed_date = :closed, updated_at = :updated, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", f.id())
                .param("lib", f.libraryId())
                .param("outstanding", f.outstandingAmount())
                .param("status", f.status().name())
                .param("reason", f.waiverReason())
                .param("closed", date(f.closedDate()))
                .param("updated", Jdbc.ts(f.updatedAt()))
                .param("version", f.version())
                .update();
    }

    public void insertPayment(UUID libraryId, Payment p) {
        jdbc.sql("""
                INSERT INTO payment (id, library_id, fine_id, payment_date, amount, created_at)
                VALUES (:id, :lib, :fine, :date, :amount, :created)
                """)
                .param("id", p.id())
                .param("lib", libraryId)
                .param("fine", p.fineId())
                .param("date", Date.valueOf(p.date()))
                .param("amount", p.amount())
                .param("created", Jdbc.ts(p.createdAt()))
                .update();
    }

    public boolean paymentExists(UUID paymentId) {
        return jdbc.sql("SELECT count(*) FROM payment WHERE id = :id").param("id", paymentId).query(Long.class)
                .single() > 0;
    }

    public Optional<Fine> find(UUID libraryId, UUID id) {
        return withPayments(jdbc.sql("SELECT * FROM fine WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query(FineRepository::map)
                .list()).stream().findFirst();
    }

    public Optional<Fine> ofLoan(UUID libraryId, UUID loanId, FineKind kind) {
        return withPayments(jdbc.sql("SELECT * FROM fine WHERE library_id = :lib AND loan_id = :loan AND kind = :kind")
                .param("lib", libraryId)
                .param("loan", loanId)
                .param("kind", kind.name())
                .query(FineRepository::map)
                .list()).stream().findFirst();
    }

    /** The Unpaid and PartiallyPaid fines of a patron (FR-7, FR-44). */
    public List<Fine> openOfPatron(UUID libraryId, UUID patronId) {
        return withPayments(jdbc.sql("""
                SELECT * FROM fine WHERE library_id = :lib AND patron_id = :patron
                   AND status IN ('UNPAID', 'PARTIALLY_PAID')
                 ORDER BY issue_date, created_at
                """)
                .param("lib", libraryId)
                .param("patron", patronId)
                .query(FineRepository::map)
                .list());
    }

    public List<Fine> changedSince(UUID libraryId, long since, long upTo, int limit) {
        return withPayments(jdbc.sql("""
                SELECT * FROM fine WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(FineRepository::map)
                .list());
    }

    /** Adds the payments of the fines with one query. */
    private List<Fine> withPayments(List<Fine> fines) {
        if (fines.isEmpty()) {
            return fines;
        }
        Map<UUID, List<Payment>> byFine = new HashMap<>();
        jdbc.sql("SELECT * FROM payment WHERE fine_id IN (:ids) ORDER BY created_at, id")
                .param("ids", fines.stream().map(Fine::id).toList())
                .query((rs, row) -> new Payment(rs.getObject("id", UUID.class), rs.getObject("fine_id", UUID.class),
                        rs.getDate("payment_date").toLocalDate(), rs.getBigDecimal("amount"),
                        Jdbc.instant(rs, "created_at")))
                .list()
                .forEach(p -> byFine.computeIfAbsent(p.fineId(), k -> new ArrayList<>()).add(p));
        return fines.stream().map(f -> new Fine(f.id(), f.libraryId(), f.patronId(), f.loanId(), f.kind(),
                f.amount(), f.outstandingAmount(), f.issueDate(), f.status(), f.waiverReason(), f.closedDate(),
                byFine.getOrDefault(f.id(), List.of()), f.createdAt(), f.updatedAt(), f.version())).toList();
    }

    private static Date date(LocalDate d) {
        return d == null ? null : Date.valueOf(d);
    }

    private static Fine map(ResultSet rs, int row) throws SQLException {
        Date closed = rs.getDate("closed_date");
        return new Fine(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                rs.getObject("patron_id", UUID.class), rs.getObject("loan_id", UUID.class),
                FineKind.valueOf(rs.getString("kind")), rs.getBigDecimal("amount"),
                rs.getBigDecimal("outstanding_amount"), rs.getDate("issue_date").toLocalDate(),
                FineStatus.valueOf(rs.getString("status")), rs.getString("waiver_reason"),
                closed == null ? null : closed.toLocalDate(), List.of(), Jdbc.instant(rs, "created_at"),
                Jdbc.instant(rs, "updated_at"), rs.getLong("version"));
    }
}
