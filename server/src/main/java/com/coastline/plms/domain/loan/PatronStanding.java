package com.coastline.plms.domain.loan;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.Money;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.patron.PatronStatus;

/**
 * What the lending rules need to know about a patron: the stored status, the number of active loans, how many of
 * them are overdue, and the unpaid fines. Blocked is derived and not stored (FR-44, roadmap decision 6): a patron is
 * Blocked while a loan is overdue or the unpaid fines (with the rest of partly paid ones) are more than the blocking
 * threshold of the policy. Scenario lateReturnWithFine: Mehmet is Blocked from 16 November, after the return because
 * of the 6 TL fine (threshold 5 TL), and Active again when it is paid.
 */
public record PatronStanding(String name, PatronStatus status, int activeLoans, int overdueLoans,
        BigDecimal unpaidFines, BigDecimal blockingThreshold) {

    public PatronStanding {
        unpaidFines = Money.of(unpaidFines);
        blockingThreshold = Money.of(blockingThreshold);
    }

    public static PatronStanding of(Patron patron, Collection<Loan> activeLoans, Collection<Fine> fines,
            LocalDate today, BigDecimal blockingThreshold) {
        int overdue = (int) activeLoans.stream().filter(l -> l.isOverdue(today)).count();
        BigDecimal unpaid = fines.stream().map(Fine::owed).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new PatronStanding(patron.data().name(), patron.status(), activeLoans.size(), overdue, unpaid,
                blockingThreshold);
    }

    public boolean finesAboveThreshold() {
        return unpaidFines.compareTo(blockingThreshold) > 0;
    }

    public boolean blocked() {
        return overdueLoans > 0 || finesAboveThreshold();
    }

    /** "1 overdue loan and unpaid fines of 6,00 TL (blocking threshold 5,00 TL)" – why the patron is blocked. */
    public String blockedBecause() {
        List<String> why = new ArrayList<>();
        if (overdueLoans > 0) {
            why.add(overdueLoans + " overdue loan" + (overdueLoans == 1 ? "" : "s"));
        }
        if (finesAboveThreshold()) {
            why.add("unpaid fines of " + Money.format(unpaidFines) + " (blocking threshold "
                    + Money.format(blockingThreshold) + ")");
        }
        return String.join(" and ", why);
    }

    /** What ends the block (NFR-2). */
    public String unblockHint() {
        String loans = "the return of the overdue loan" + (overdueLoans == 1 ? "" : "s");
        if (overdueLoans > 0 && finesAboveThreshold()) {
            return "Record " + loans + " and the payment of the fines first.";
        }
        if (overdueLoans > 0) {
            return "Record " + loans + " first.";
        }
        return "Record the payment of the fines (or waive them) first.";
    }
}
