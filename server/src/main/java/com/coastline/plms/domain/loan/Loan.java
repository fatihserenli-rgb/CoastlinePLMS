package com.coastline.plms.domain.loan;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

/**
 * Class Loan of the analysis model «transaction»: the lending of one copy to one patron, from the loan date to the
 * return date (FR-27, FR-30). A loan is active until it is closed by a return or by the report of a loss.
 */
public record Loan(UUID id, UUID libraryId, UUID copyId, UUID mediaItemId, UUID patronId, LocalDate loanDate,
        LocalDate dueDate, LocalDate returnDate, int renewalCount, boolean lost, LoanTerms terms, Instant createdAt,
        Instant updatedAt, long version) {

    public boolean isActive() {
        return returnDate == null;
    }

    /** Glossary "Overdue": the due date has passed while the copy has not been returned. */
    public boolean isOverdue(LocalDate today) {
        return isActive() && today.isAfter(dueDate);
    }

    /** Days after the due date (0 if not overdue); for a closed loan up to the return date. */
    public long daysLate(LocalDate today) {
        LocalDate end = isActive() ? today : returnDate;
        return Math.max(0, ChronoUnit.DAYS.between(dueDate, end));
    }

    public Loan closed(LocalDate on, boolean wasLost, Instant now, long newVersion) {
        return new Loan(id, libraryId, copyId, mediaItemId, patronId, loanDate, dueDate, on, renewalCount, wasLost,
                terms, createdAt, now, newVersion);
    }

    public Loan renewed(LocalDate newDueDate, Instant now, long newVersion) {
        return new Loan(id, libraryId, copyId, mediaItemId, patronId, loanDate, newDueDate, returnDate,
                renewalCount + 1, lost, terms, createdAt, now, newVersion);
    }
}
