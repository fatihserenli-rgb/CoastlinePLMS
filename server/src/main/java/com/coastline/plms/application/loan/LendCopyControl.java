package com.coastline.plms.application.loan;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.reservation.ReservationControl;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.ConflictException;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyEvent;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.library.LibraryPolicy;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanRules;
import com.coastline.plms.domain.loan.LoanTerms;
import com.coastline.plms.domain.loan.PatronStanding;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import org.springframework.stereotype.Service;

/**
 * Control object LendCopyControl of the analysis model (UC-7 Lend Copy, Figure 3.9; FR-27 – FR-29, FR-35): checks the
 * eligibility of the patron and the availability of the copy, reads the loan period from the library policy, creates
 * the loan and changes the status of the copy. If a check fails, no loan is created and the reason is returned.
 */
@Service
public class LendCopyControl {

    private final LoanRepository loans;
    private final LoanLookup lookup;
    private final CatalogControl catalog;
    private final LibraryRepository libraries;
    private final ReservationControl reservations;

    public LendCopyControl(LoanRepository loans, LoanLookup lookup, CatalogControl catalog,
            LibraryRepository libraries, ReservationControl reservations) {
        this.loans = loans;
        this.lookup = lookup;
        this.catalog = catalog;
        this.libraries = libraries;
        this.reservations = reservations;
    }

    public void lend(CommandContext ctx, UUID loanId, UUID copyId, UUID patronId) {
        lend(ctx, loanId, copyId, patronId, null, null);
    }

    /**
     * @param copyVersion the version of the copy the device knew (null: unknown); a loan made on another device after
     *        it is a conflict (FR-81), not a refusal
     * @param replaceLoanId FR-81: the librarian chose to keep this loan rather than the loan of another device for the
     *        same copy; that loan is cancelled
     */
    public void lend(CommandContext ctx, UUID loanId, UUID copyId, UUID patronId, Long copyVersion,
            UUID replaceLoanId) {
        if (loans.find(ctx.libraryId(), loanId).isPresent()) {
            return; // the device sent it twice
        }
        Copy copy = catalog.requireCopy(ctx, copyId);
        Patron patron = lookup.requirePatron(ctx, patronId);
        LibraryPolicy policy = libraries.findPolicy(ctx.libraryId()).orElseThrow();
        CopyStatus status = copy.status();

        // FR-81, UC-23 4a: another device lent the copy while this one was offline
        if (status == CopyStatus.ON_LOAN) {
            Loan other = loans.activeOfCopy(ctx.libraryId(), copyId).orElse(null);
            if (other != null && other.patronId().equals(patronId)) {
                return; // both devices lent it to the same patron: the loan exists already
            }
            if (other != null && other.id().equals(replaceLoanId)) {
                String otherName = lookup.requirePatron(ctx, other.patronId()).data().name();
                loans.cancel(other, ctx.now(), ctx.nextVersion());
                catalog.recordEvent(ctx, copyId, CopyEvent.Kind.CHANGED, "Loan to " + otherName
                        + " cancelled: another device lent the copy at the same time and that loan was kept");
                status = CopyStatus.AVAILABLE;
            } else if (other != null && copyVersion != null && copy.version() > copyVersion) {
                Patron theirs = lookup.requirePatron(ctx, other.patronId());
                String label = catalog.copyLabel(ctx.libraryId(), copy.mediaItemId(), copyId);
                Map<String, Object> details = new LinkedHashMap<>();
                details.put("kind", "LOAN");
                details.put("copy", label);
                details.put("loanId", other.id().toString());
                details.put("patronId", other.patronId().toString());
                details.put("patronName", theirs.data().name());
                details.put("loanDate", other.loanDate().toString());
                details.put("dueDate", other.dueDate().toString());
                details.put("myPatronName", patron.data().name());
                throw new ConflictException(label + " was lent to " + theirs.data().name()
                        + " on another device in the meantime.", details);
            }
        }
        PatronStanding standing = lookup.standing(ctx, patron);

        // UC-7 step 3 (FR-28): a Held copy only to the patron it is held for (3b)
        boolean heldForPatron = status == CopyStatus.HELD && reservations.isHeldFor(ctx, copyId, patronId);
        LoanRules.checkCanLend(standing, policy.borrowingLimit(), status, heldForPatron);

        LocalDate today = LoanLookup.today(ctx);
        LocalDate due = LoanRules.dueDate(today, policy.loanPeriodDays()); // FR-27
        loans.insert(new Loan(loanId, ctx.libraryId(), copyId, copy.mediaItemId(), patronId, today, due, null, 0,
                false, LoanTerms.of(policy), ctx.now(), ctx.now(), ctx.nextVersion()));
        // FR-29, FR-35. Low-stock notifications (UC-7 6a) follow with the notifications in step 9.
        catalog.changeForLoan(ctx, copy, CopyStatus.ON_LOAN, copy.data().condition(), CopyEvent.Kind.LENT,
                "Lent to " + patron.data().name() + ", due " + due.format(LoanRules.DATE)
                        + (heldForPatron ? " (reservation fulfilled)" : ""));
        // UC-7 step 6: the patron's reservation of the item is fulfilled
        reservations.fulfil(ctx, patronId, copy.mediaItemId(), copyId);
    }
}
