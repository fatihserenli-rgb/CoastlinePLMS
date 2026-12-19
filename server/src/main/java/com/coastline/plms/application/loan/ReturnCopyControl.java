package com.coastline.plms.application.loan;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.fine.FineControl;
import com.coastline.plms.application.reservation.ReservationControl;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.domain.catalog.Condition;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyEvent;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.Money;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import org.springframework.stereotype.Service;

/**
 * Control object ReturnCopyControl of the analysis model (UC-8 Return Copy, Figure 3.10; FR-30, FR-31, FR-34, FR-35,
 * FR-38, FR-41, FR-45): closes the loan with the current date, assesses the late fine (UC-9) and holds the copy for
 * the first patron in the reservation queue – or makes it Available. A lost copy closes the loan with an optional
 * replacement fine.
 */
@Service
public class ReturnCopyControl {

    private final LoanRepository loans;
    private final LoanLookup lookup;
    private final CatalogControl catalog;
    private final FineControl fines;
    private final ReservationControl reservations;

    public ReturnCopyControl(LoanRepository loans, LoanLookup lookup, CatalogControl catalog, FineControl fines,
            ReservationControl reservations) {
        this.loans = loans;
        this.lookup = lookup;
        this.catalog = catalog;
        this.fines = fines;
        this.reservations = reservations;
    }

    /**
     * @param lost        UC-8 1a: the patron lost the copy; the loan is closed and the copy becomes Lost
     * @param condition   UC-8 step 2 (optional): the condition of the copy when it comes back, e.g. Damaged (FR-34)
     * @param fineId      the id of the fine the device created for this return (optional)
     * @param replacement FR-45: the replacement fine entered by the librarian for a lost copy (optional)
     */
    public void returnCopy(CommandContext ctx, UUID loanId, boolean lost, Condition condition, UUID fineId,
            BigDecimal replacement) {
        Loan loan = lookup.requireLoan(ctx, loanId);
        if (!loan.isActive()) {
            return; // already closed, e.g. recorded on another device: the copy is back either way
        }
        Copy copy = catalog.requireCopy(ctx, loan.copyId());
        Patron patron = lookup.requirePatron(ctx, loan.patronId());

        LocalDate today = LoanLookup.today(ctx);
        // a loan cannot end before it began (possible only after moving the developer clock back)
        LocalDate returnDate = today.isBefore(loan.loanDate()) ? loan.loanDate() : today;
        Loan closed = loan.closed(returnDate, lost, ctx.now(), ctx.nextVersion());
        loans.update(closed); // FR-30

        Condition before = copy.data().condition();
        Condition after = condition == null ? before : condition;
        if (lost) {
            Optional<Fine> fine = fines.replacementFine(ctx, closed, fineId, replacement); // FR-45
            catalog.changeForLoan(ctx, copy, CopyStatus.LOST, after, CopyEvent.Kind.LOST,
                    "Lost during the loan to " + patron.data().name() + "; the loan was closed"
                            + fine.map(f -> ", replacement fine " + Money.format(f.amount())).orElse(""));
            return;
        }
        List<String> what = new ArrayList<>();
        what.add("Returned by " + patron.data().name());
        long late = closed.daysLate(returnDate);
        if (late > 0) {
            what.add(late + " day" + (late == 1 ? "" : "s") + " late");
        }
        // UC-8 step 4: UC-9 Assess Fine
        fines.assessLateFine(ctx, closed, fineId).ifPresent(f -> what.add("late fine " + Money.format(f.amount())));
        if (after != before) {
            what.add("condition " + CatalogControl.label(before) + " → " + CatalogControl.label(after)); // FR-34
        }
        // UC-8 step 5, FR-31: Held for the first patron in the queue, otherwise Available
        Optional<ReservationControl.Hold> hold = reservations.holdForNext(ctx, copy.mediaItemId(), copy.id());
        hold.ifPresent(h -> what.add(h.describe()));
        catalog.changeForLoan(ctx, copy, hold.isPresent() ? CopyStatus.HELD : CopyStatus.AVAILABLE, after,
                CopyEvent.Kind.RETURNED, String.join(", ", what));
    }
}
