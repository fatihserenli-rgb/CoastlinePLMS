package com.coastline.plms.application.loan;

import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.reservation.ReservationControl;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.domain.catalog.CopyEvent;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanRules;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import org.springframework.stereotype.Service;

/**
 * Control object for UC-10 Renew Loan (FR-32, FR-33, FR-35): extends the due date by the loan period of the loan and
 * counts the renewal; refused while another patron is waiting for the item (FR-33).
 */
@Service
public class RenewLoanControl {

    private final LoanRepository loans;
    private final LoanLookup lookup;
    private final CatalogControl catalog;
    private final ReservationControl reservations;

    public RenewLoanControl(LoanRepository loans, LoanLookup lookup, CatalogControl catalog,
            ReservationControl reservations) {
        this.loans = loans;
        this.lookup = lookup;
        this.catalog = catalog;
        this.reservations = reservations;
    }

    public void renew(CommandContext ctx, UUID loanId) {
        Loan loan = lookup.requireLoan(ctx, loanId);
        Patron patron = lookup.requirePatron(ctx, loan.patronId());
        LocalDate due = LoanRules.renew(loan, lookup.standing(ctx, patron),
                reservations.isWaitingFor(ctx, loan.mediaItemId()));
        Loan renewed = loan.renewed(due, ctx.now(), ctx.nextVersion());
        loans.update(renewed);
        catalog.recordEvent(ctx, loan.copyId(), CopyEvent.Kind.RENEWED,
                "Loan of " + patron.data().name() + " renewed (" + renewed.renewalCount() + " of "
                        + loan.terms().maxRenewals() + "), now due " + due.format(LoanRules.DATE));
    }
}
