package com.coastline.plms.domain.notification;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanTerms;
import org.junit.jupiter.api.Test;

/** When notifications are due and what they say (FR-47, FR-50 – FR-52, decision 9). */
class NotificationRulesTest {

    static final UUID LOAN = UUID.fromString("00000000-0000-0000-0000-000000000001");

    static Loan loan(String due, String returned) {
        return new Loan(LOAN, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                LocalDate.parse(due).minusDays(14), LocalDate.parse(due), returned == null ? null : LocalDate.parse(returned),
                0, false, new LoanTerms(14, 2, new BigDecimal("2"), 1, new BigDecimal("50")), Instant.EPOCH,
                Instant.EPOCH, 1);
    }

    static NotificationRules.Due on(String today) {
        return NotificationRules.forLoan(loan("2026-11-15", null), "Dune (copy 1)", "Mehmet Kaya",
                LocalDate.parse(today), 2).orElse(null);
    }

    @Test
    void scenarioLateReturnWithFine() { // steps 1 and 2
        assertThat(on("2026-11-12")).isNull();
        NotificationRules.Due due = on("2026-11-13");
        assertThat(due.type()).isEqualTo(NotificationType.DUE_SOON);
        assertThat(due.message()).isEqualTo("Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).");
        assertThat(on("2026-11-14").message()).isEqualTo("Dune (copy 1) lent to Mehmet Kaya is due tomorrow (15.11.2026).");
        assertThat(on("2026-11-15").message()).isEqualTo("Dune (copy 1) lent to Mehmet Kaya is due today (15.11.2026).");

        NotificationRules.Due overdue = on("2026-11-16");
        assertThat(overdue.type()).isEqualTo(NotificationType.OVERDUE);
        assertThat(overdue.message()).isEqualTo("Dune (copy 1) lent to Mehmet Kaya is 1 day overdue (due 15.11.2026).");
        assertThat(on("2026-11-19").message()).contains("is 4 days overdue");
    }

    @Test
    void keys() { // decision 9 and FR-51
        // due soon: once per due date – the same key on 13, 14 and 15 November
        assertThat(on("2026-11-13").dedupKey()).isEqualTo(on("2026-11-15").dedupKey())
                .isEqualTo("DUE_SOON:" + LOAN + ":2026-11-15");
        // overdue: once per day
        assertThat(on("2026-11-16").dedupKey()).isEqualTo("OVERDUE:" + LOAN + ":2026-11-16")
                .isNotEqualTo(on("2026-11-17").dedupKey());
    }

    @Test
    void reminderOfZeroDaysAndClosedLoans() { // decision 17
        assertThat(NotificationRules.forLoan(loan("2026-11-15", null), "x", "y", LocalDate.parse("2026-11-14"), 0)).isEmpty();
        assertThat(NotificationRules.forLoan(loan("2026-11-15", null), "x", "y", LocalDate.parse("2026-11-15"), 0)).isPresent();
        assertThat(NotificationRules.forLoan(loan("2026-11-15", "2026-11-14"), "x", "y", LocalDate.parse("2026-11-20"), 2))
                .isEmpty();
    }

    @Test
    void reservations() { // FR-52
        UUID r = UUID.randomUUID();
        assertThat(NotificationRules.ready(r, "Dune (copy 1)", "Zeynep Ak", LocalDate.parse("2026-11-22")).message())
                .isEqualTo("Dune (copy 1) is held for Zeynep Ak until 22.11.2026.");
        assertThat(NotificationRules.holdExpired(r, "Dune", "Zeynep Ak", LocalDate.parse("2026-11-23"), "Can Demir")
                .message()).isEqualTo("The hold of Dune for Zeynep Ak expired on 23.11.2026; the copy is now held for Can Demir.");
        assertThat(NotificationRules.holdExpired(r, "Dune", "Zeynep Ak", LocalDate.parse("2026-11-23"), null).message())
                .isEqualTo("The hold of Dune for Zeynep Ak expired on 23.11.2026; the copy is available again.");
    }

    @Test
    void lowStock() { // FR-47, decision 8
        assertThat(NotificationRules.fellBelowThreshold(2, 1, 2)).isTrue();
        assertThat(NotificationRules.fellBelowThreshold(1, 0, 2)).isFalse(); // already below
        assertThat(NotificationRules.fellBelowThreshold(3, 2, 2)).isFalse();
        assertThat(NotificationRules.fellBelowThreshold(1, 0, 0)).isFalse(); // threshold 0 = off
        assertThat(NotificationRules.lowStock("Dune", 0, 1)).isEqualTo("Low stock: “Dune” has 0 available copies (threshold 1).");
        assertThat(NotificationRules.lowStock("Dune", 1, 2)).isEqualTo("Low stock: “Dune” has 1 available copy (threshold 2).");
    }
}
