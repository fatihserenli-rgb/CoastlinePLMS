package com.coastline.plms.domain.library;

import java.math.BigDecimal;

/**
 * The rules of a library (FR-65). Amounts are in Turkish lira (NFR-4).
 * Changing the policy (UC-18) applies to loans, reservations and fines created afterwards; each loan keeps a copy of
 * the values that were valid when it was created (step 7). The numbers are boxed so that a missing value in a change
 * can be reported (PolicyRules).
 */
public record LibraryPolicy(
        Integer loanPeriodDays,
        Integer maxRenewals,
        Integer borrowingLimit,
        BigDecimal dailyFineRate,
        Integer gracePeriodDays,
        BigDecimal maxFinePerLoan,
        BigDecimal blockingThreshold,
        Integer holdPeriodDays,
        Integer reminderDays,
        Integer readingReminderDays) {

    /**
     * Policy of a new library. The values follow the RAD scenarios (Section 3.4.1): loan period 14 days,
     * grace period 1 day, 2 TL per day, hold period 3 days, borrowing limit 5, reminder 2 days before the due date.
     * The blocking threshold of 5 TL keeps the patron with the 6 TL fine of scenario lateReturnWithFine Blocked
     * until the fine is paid.
     */
    public static LibraryPolicy defaults() {
        return new LibraryPolicy(14, 2, 5, new BigDecimal("2.00"), 1, new BigDecimal("50.00"),
                new BigDecimal("5.00"), 3, 2, 7);
    }
}
