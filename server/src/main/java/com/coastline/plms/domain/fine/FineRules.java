package com.coastline.plms.domain.fine;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Map;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.loan.LoanTerms;

/**
 * Rules for fines (FR-41 – FR-45, UC-9, UC-12). The devices check the same rules (client/src/fines/fineRules.ts);
 * both are tested with the vectors in rules/fine-rules.json (NFR-12).
 */
public final class FineRules {

    /** Upper limit of a replacement fine and of a payment, against typing errors (like the policy, decision 17). */
    public static final BigDecimal MAX_AMOUNT = new BigDecimal("100000.00");
    public static final int MAX_REASON = 500;

    private FineRules() {
    }

    /**
     * UC-9 step 1: the days late beyond the grace period (0 if the copy came back within it). The grace period and
     * the rates are those of the loan (decision 4, UC-9 quality requirement).
     */
    public static long daysCharged(LoanTerms terms, LocalDate dueDate, LocalDate returnDate) {
        long late = ChronoUnit.DAYS.between(dueDate, returnDate);
        return Math.max(0, late - terms.gracePeriodDays());
    }

    /**
     * FR-41, UC-9 step 2: daily fine rate × days beyond the grace period, limited to the maximum fine per loan.
     * Scenario lateReturnWithFine: due 15.11., returned 19.11., grace 1 day, 2 TL → 3 × 2 TL = 6 TL.
     *
     * @return the amount; zero means that no fine is created (UC-9 1a)
     */
    public static BigDecimal lateFine(LoanTerms terms, LocalDate dueDate, LocalDate returnDate) {
        long days = daysCharged(terms, dueDate, returnDate);
        BigDecimal fine = Money.of(terms.dailyFineRate()).multiply(BigDecimal.valueOf(days));
        return Money.of(fine.min(Money.of(terms.maxFinePerLoan())));
    }

    /** FR-42, UC-12 2a: a payment must be positive and not larger than the outstanding amount. */
    public static void checkPayment(Fine fine, BigDecimal amount) {
        checkOpen(fine);
        if (amount == null || amount.signum() <= 0) {
            throw invalid("Enter an amount greater than 0,00 TL.", "Enter the amount the patron pays.");
        }
        if (amount.stripTrailingZeros().scale() > 2) {
            throw invalid("Enter the amount with at most two decimals.", "For example 6,50.");
        }
        if (amount.compareTo(fine.outstandingAmount()) > 0) {
            throw new DomainException(ErrorCode.PAYMENT_TOO_LARGE,
                    "The payment of " + Money.format(amount) + " is more than the outstanding "
                            + Money.format(fine.outstandingAmount()) + ".",
                    "Enter at most " + Money.format(fine.outstandingAmount()) + ".", Map.of("field", "amount"));
        }
    }

    /**
     * FR-43, UC-12 2b: a waiver needs a reason.
     *
     * @return the cleaned reason
     */
    public static String checkWaiver(Fine fine, String reason) {
        checkOpen(fine);
        String r = reason == null ? "" : reason.trim();
        if (r.isEmpty()) {
            throw new DomainException(ErrorCode.VALIDATION, "Enter the reason for the waiver.",
                    "A fine can only be waived with a reason.", Map.of("field", "reason"));
        }
        return r.length() > MAX_REASON ? r.substring(0, MAX_REASON) : r;
    }

    /** FR-45: the amount the librarian enters for a lost copy (0 records the loss without a fine). */
    public static BigDecimal checkReplacementAmount(BigDecimal amount) {
        if (amount == null) {
            return Money.ZERO;
        }
        if (amount.signum() < 0 || amount.compareTo(MAX_AMOUNT) > 0 || amount.stripTrailingZeros().scale() > 2) {
            throw invalid("The replacement fine must be between 0 and 100000 TL.",
                    "Correct the amount; 0 records the loss without a fine.");
        }
        return Money.of(amount);
    }

    private static void checkOpen(Fine fine) {
        switch (fine.status()) {
            case PAID -> throw new DomainException(ErrorCode.NOT_ALLOWED, "The fine is already paid.",
                    "Nothing is owed for this fine any more.");
            case WAIVED -> throw new DomainException(ErrorCode.NOT_ALLOWED, "The fine was waived.",
                    "Nothing is owed for this fine any more.");
            default -> {
            }
        }
    }

    private static DomainException invalid(String message, String hint) {
        return new DomainException(ErrorCode.VALIDATION, message, hint, Map.of("field", "amount"));
    }
}
