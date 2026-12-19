package com.coastline.plms.domain.fine;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Class Fine of the analysis model: an amount charged to a patron for a late return (FR-41) or for a copy lost during
 * a loan (FR-45). Payments reduce the outstanding amount (FR-42); a waiver closes the fine with a reason (FR-43).
 */
public record Fine(UUID id, UUID libraryId, UUID patronId, UUID loanId, FineKind kind, BigDecimal amount,
        BigDecimal outstandingAmount, LocalDate issueDate, FineStatus status, String waiverReason,
        LocalDate closedDate, List<Payment> payments, Instant createdAt, Instant updatedAt, long version) {

    public Fine {
        payments = List.copyOf(payments);
    }

    public static Fine issue(UUID id, UUID libraryId, UUID patronId, UUID loanId, FineKind kind, BigDecimal amount,
            LocalDate on, Instant now, long version) {
        BigDecimal a = Money.of(amount);
        return new Fine(id, libraryId, patronId, loanId, kind, a, a, on, FineStatus.UNPAID, null, null, List.of(),
                now, now, version);
    }

    /** FR-42: the payment reduces the outstanding amount; at zero the fine is Paid, otherwise PartiallyPaid. */
    public Fine paid(Payment payment, Instant now, long newVersion) {
        BigDecimal rest = Money.of(outstandingAmount.subtract(payment.amount()));
        List<Payment> all = new ArrayList<>(payments);
        all.add(payment);
        boolean done = rest.signum() == 0;
        return new Fine(id, libraryId, patronId, loanId, kind, amount, rest, issueDate,
                done ? FineStatus.PAID : FineStatus.PARTIALLY_PAID, waiverReason, done ? payment.date() : null, all,
                createdAt, now, newVersion);
    }

    /** FR-43: the outstanding amount is kept, so that the list shows how much was waived. */
    public Fine waived(String reason, LocalDate on, Instant now, long newVersion) {
        return new Fine(id, libraryId, patronId, loanId, kind, amount, outstandingAmount, issueDate, FineStatus.WAIVED,
                reason, on, payments, createdAt, now, newVersion);
    }

    /** What the patron still owes for this fine (zero when Paid or Waived). */
    public BigDecimal owed() {
        return status.isOpen() ? outstandingAmount : Money.ZERO;
    }
}
