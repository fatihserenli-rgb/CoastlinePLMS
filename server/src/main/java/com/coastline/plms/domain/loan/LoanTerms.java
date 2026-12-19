package com.coastline.plms.domain.loan;

import java.math.BigDecimal;

import com.coastline.plms.domain.library.LibraryPolicy;

/**
 * The policy values a loan keeps from the moment it was created (roadmap decision 4, FR-65): renewals use the loan
 * period and the maximum renewals, the late fine (step 8) the fine values. Changing the policy later does not change
 * existing loans.
 */
public record LoanTerms(int loanPeriodDays, int maxRenewals, BigDecimal dailyFineRate, int gracePeriodDays,
        BigDecimal maxFinePerLoan) {

    public static LoanTerms of(LibraryPolicy p) {
        return new LoanTerms(p.loanPeriodDays(), p.maxRenewals(), p.dailyFineRate(), p.gracePeriodDays(),
                p.maxFinePerLoan());
    }
}
