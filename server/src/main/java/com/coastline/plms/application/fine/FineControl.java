package com.coastline.plms.application.fine;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.FineKind;
import com.coastline.plms.domain.fine.FineRules;
import com.coastline.plms.domain.fine.Money;
import com.coastline.plms.domain.fine.Payment;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.infrastructure.persistence.FineRepository;
import org.springframework.stereotype.Service;

/**
 * Control object for UC-9 Assess Fine (included by UC-8 Return Copy) and UC-12 Manage Fines (FR-41 – FR-45). Called
 * inside the transaction of a command.
 */
@Service
public class FineControl {

    private final FineRepository fines;

    public FineControl(FineRepository fines) {
        this.fines = fines;
    }

    /**
     * UC-9: a copy came back later than its due date plus the grace period → a late fine with the status Unpaid
     * (FR-41), computed with the policy values of the loan (decision 4).
     *
     * @param fineId the id chosen by the device (so that the fine it shows offline is the same), or null
     * @return the fine, or empty if the copy came back in time (UC-9 1a)
     */
    public Optional<Fine> assessLateFine(CommandContext ctx, Loan closed, UUID fineId) {
        Optional<Fine> existing = fines.ofLoan(ctx.libraryId(), closed.id(), FineKind.LATE_RETURN);
        if (existing.isPresent()) {
            return existing;
        }
        BigDecimal amount = FineRules.lateFine(closed.terms(), closed.dueDate(), closed.returnDate());
        if (amount.signum() == 0) {
            return Optional.empty();
        }
        return Optional.of(issue(ctx, fineId, closed, FineKind.LATE_RETURN, amount));
    }

    /**
     * FR-45, UC-9 1b: the copy was lost during the loan → a replacement fine with the amount entered by the
     * librarian (none for 0).
     */
    public Optional<Fine> replacementFine(CommandContext ctx, Loan closed, UUID fineId, BigDecimal entered) {
        BigDecimal amount = FineRules.checkReplacementAmount(entered);
        Optional<Fine> existing = fines.ofLoan(ctx.libraryId(), closed.id(), FineKind.REPLACEMENT);
        if (existing.isPresent() || amount.signum() == 0) {
            return existing;
        }
        return Optional.of(issue(ctx, fineId, closed, FineKind.REPLACEMENT, amount));
    }

    /** FR-42, UC-12: Paid when the outstanding amount reaches zero, otherwise PartiallyPaid. */
    public void recordPayment(CommandContext ctx, UUID fineId, UUID paymentId, BigDecimal amount) {
        if (fines.paymentExists(paymentId)) {
            return; // the device sent it twice
        }
        Fine fine = require(ctx, fineId);
        FineRules.checkPayment(fine, amount);
        Payment payment = new Payment(paymentId, fineId, today(ctx), Money.of(amount), ctx.now());
        fines.insertPayment(ctx.libraryId(), payment);
        fines.update(fine.paid(payment, ctx.now(), ctx.nextVersion()));
    }

    /** FR-43, UC-12 2b: Waived, with the reason. */
    public void waive(CommandContext ctx, UUID fineId, String reason) {
        Fine fine = require(ctx, fineId);
        String clean = FineRules.checkWaiver(fine, reason);
        fines.update(fine.waived(clean, today(ctx), ctx.now(), ctx.nextVersion()));
    }

    private Fine issue(CommandContext ctx, UUID fineId, Loan loan, FineKind kind, BigDecimal amount) {
        UUID id = fineId == null || fines.find(ctx.libraryId(), fineId).isPresent() ? UUID.randomUUID() : fineId;
        Fine fine = Fine.issue(id, ctx.libraryId(), loan.patronId(), loan.id(), kind, amount, loan.returnDate(),
                ctx.now(), ctx.nextVersion());
        fines.insert(fine);
        return fine;
    }

    private Fine require(CommandContext ctx, UUID id) {
        return fines.find(ctx.libraryId(), id).orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND,
                "The fine does not exist.", "Reload the fines; it may not be synchronised yet."));
    }

    private static LocalDate today(CommandContext ctx) {
        return LocalDate.ofInstant(ctx.now(), LibraryClock.ZONE);
    }
}
