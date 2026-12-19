package com.coastline.plms.domain.library;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;

/**
 * Validation of the library policy (FR-65, UC-18 step 3): no negative numbers, sensible upper limits, the maximum
 * fine not below the daily fine. The devices check the same rules (client/src/library/policyRules.ts); both are
 * tested with the vectors in rules/policy-validation.json.
 * <p>
 * Interpretation: "positive numbers" in UC-18 is read as "not negative" where zero has a meaning – no renewals,
 * no grace period, no late fines, blocking at any unpaid fine, reminder on the due date.
 */
public final class PolicyRules {

    private static final BigDecimal MAX_DAILY = new BigDecimal("1000");
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("100000");

    private PolicyRules() {
    }

    /** All errors per field; empty if the policy is valid. */
    public static Map<String, String> errors(LibraryPolicy p) {
        Map<String, String> e = new LinkedHashMap<>();
        range(e, "loanPeriodDays", p.loanPeriodDays(), 1, 365, "The loan period must be between 1 and 365 days.");
        range(e, "maxRenewals", p.maxRenewals(), 0, 20, "The number of renewals must be between 0 and 20.");
        range(e, "borrowingLimit", p.borrowingLimit(), 1, 100, "The borrowing limit must be between 1 and 100 loans.");
        amount(e, "dailyFineRate", p.dailyFineRate(), MAX_DAILY, "The daily fine must be between 0 and 1000 TL.");
        range(e, "gracePeriodDays", p.gracePeriodDays(), 0, 30, "The grace period must be between 0 and 30 days.");
        amount(e, "maxFinePerLoan", p.maxFinePerLoan(), MAX_AMOUNT,
                "The maximum fine per loan must be between 0 and 100000 TL.");
        amount(e, "blockingThreshold", p.blockingThreshold(), MAX_AMOUNT,
                "The blocking threshold must be between 0 and 100000 TL.");
        range(e, "holdPeriodDays", p.holdPeriodDays(), 1, 30, "The hold period must be between 1 and 30 days.");
        range(e, "reminderDays", p.reminderDays(), 0, 30,
                "The reminder must be between 0 and 30 days before the due date.");
        range(e, "readingReminderDays", p.readingReminderDays(), 1, 365,
                "The reading reminder interval must be between 1 and 365 days.");

        if (!e.containsKey("maxFinePerLoan") && !e.containsKey("dailyFineRate") && p.maxFinePerLoan() != null
                && p.dailyFineRate() != null && p.maxFinePerLoan().compareTo(p.dailyFineRate()) < 0) {
            e.put("maxFinePerLoan", "The maximum fine per loan cannot be lower than the daily fine.");
        }
        if (!e.containsKey("reminderDays") && !e.containsKey("loanPeriodDays") && p.reminderDays() != null
                && p.loanPeriodDays() != null && p.reminderDays() >= p.loanPeriodDays()) {
            e.put("reminderDays",
                    "The reminder must come before the end of the loan period (fewer days than the loan period).");
        }
        return e;
    }

    /** Throws a {@link DomainException} with the first error and all errors in the details (NFR-17). */
    public static void check(LibraryPolicy p) {
        Map<String, String> e = errors(p);
        if (!e.isEmpty()) {
            Map.Entry<String, String> first = e.entrySet().iterator().next();
            throw new DomainException(ErrorCode.VALIDATION, first.getValue(), "Correct the marked values and save again.",
                    Map.of("field", first.getKey(), "fields", e));
        }
    }

    private static void range(Map<String, String> e, String field, Integer v, int min, int max, String message) {
        if (v == null) {
            e.put(field, "Enter a value.");
        } else if (v < min || v > max) {
            e.put(field, message);
        }
    }

    private static void amount(Map<String, String> e, String field, BigDecimal v, BigDecimal max, String message) {
        if (v == null) {
            e.put(field, "Enter a value.");
        } else if (v.signum() < 0 || v.compareTo(max) > 0) {
            e.put(field, message);
        } else if (v.stripTrailingZeros().scale() > 2) {
            e.put(field, "Amounts can have at most two decimal places.");
        }
    }
}
