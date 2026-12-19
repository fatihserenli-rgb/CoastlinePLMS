package com.coastline.plms.domain.loan;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.patron.PatronStatus;

/**
 * Rules for lending, returning and renewing (FR-27 – FR-33, UC-7, UC-8, UC-10). Violations are thrown as
 * {@link DomainException} with the cause and the next step (NFR-2, NFR-17). The devices check the same rules
 * (client/src/loans/loanRules.ts); both are tested with the vectors in rules/loan-rules.json (NFR-12).
 */
public final class LoanRules {

    /** Dates in messages: DD.MM.YYYY (NFR-4). */
    public static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    private LoanRules() {
    }

    /** FR-27: the due date is the loan date plus the loan period. */
    public static LocalDate dueDate(LocalDate loanDate, int loanPeriodDays) {
        return loanDate.plusDays(loanPeriodDays);
    }

    /**
     * FR-28, UC-7 step 3: the patron must be active, not blocked (FR-44) and below the borrowing limit; the copy must
     * be Available or held for this patron (FR-38). The first violation is thrown.
     */
    public static void checkCanLend(PatronStanding patron, int borrowingLimit, CopyStatus copy,
            boolean heldForThisPatron) {
        if (patron.status() == PatronStatus.DEACTIVATED) {
            throw new DomainException(ErrorCode.NOT_ALLOWED,
                    patron.name() + " is deactivated and cannot borrow.", "Reactivate the patron first.");
        }
        if (patron.blocked()) {
            throw blocked(patron);
        }
        if (patron.activeLoans() >= borrowingLimit) {
            throw new DomainException(ErrorCode.BORROWING_LIMIT_REACHED,
                    patron.name() + " has reached the borrowing limit (" + patron.activeLoans() + " of "
                            + borrowingLimit + " loans).",
                    "Record a return first, or raise the borrowing limit in the settings.");
        }
        switch (copy) {
            case AVAILABLE -> {
            }
            case ON_LOAN -> throw new DomainException(ErrorCode.COPY_NOT_AVAILABLE, "The copy is already on loan.",
                    "Choose another copy, or record the return of this one first.");
            case LOST -> throw new DomainException(ErrorCode.COPY_NOT_AVAILABLE, "The copy is recorded as lost.",
                    "Mark it as found first, or choose another copy.");
            case HELD -> {
                if (!heldForThisPatron) {
                    // UC-7 3b
                    throw new DomainException(ErrorCode.COPY_NOT_AVAILABLE,
                            "The copy is held for another patron's reservation.",
                            "Reserve the item for this patron instead.");
                }
            }
        }
    }

    /**
     * FR-32, FR-33, UC-10: a renewal extends the current due date by the loan period of the loan (decisions 4 and 5).
     * Refused when the maximum number of renewals is reached, a reservation is waiting, or the patron is blocked.
     *
     * @return the new due date
     */
    public static LocalDate renew(Loan loan, PatronStanding patron, boolean reservationWaiting) {
        if (!loan.isActive()) {
            throw closed(loan);
        }
        int max = loan.terms().maxRenewals();
        if (loan.renewalCount() >= max) {
            throw new DomainException(ErrorCode.RENEWAL_NOT_ALLOWED,
                    max == 0 ? "Loans cannot be renewed: the library policy allows no renewals."
                            : "The loan has reached the maximum of " + max + " renewal" + (max == 1 ? "" : "s") + ".",
                    "Record the return; the copy can then be lent again.");
        }
        if (reservationWaiting) {
            throw new DomainException(ErrorCode.RENEWAL_NOT_ALLOWED,
                    "Another patron is waiting for this item (reservation).",
                    "Record the return, so that the copy can be held for the waiting patron.");
        }
        if (patron.blocked()) {
            throw blocked(patron);
        }
        return loan.dueDate().plusDays(loan.terms().loanPeriodDays());
    }

    private static DomainException blocked(PatronStanding patron) {
        return new DomainException(ErrorCode.PATRON_BLOCKED,
                patron.name() + " is blocked: " + patron.blockedBecause() + ".", patron.unblockHint());
    }

    private static DomainException closed(Loan loan) {
        return new DomainException(ErrorCode.NOT_ALLOWED,
                "The loan was already closed on " + loan.returnDate().format(DATE) + ".",
                "Reload the loans; another device may have recorded the return.");
    }
}
