package com.coastline.plms.domain.loan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.FineKind;
import com.coastline.plms.domain.fine.Payment;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.patron.PatronData;
import com.coastline.plms.domain.patron.PatronStatus;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** The lending rules against the vectors shared with the devices (rules/loan-rules.json, NFR-12). */
class LoanRulesTest {

    static final ObjectMapper json = JsonMapper.builder().build();
    static final JsonNode vectors = read();

    static JsonNode read() {
        try {
            return json.readTree(Files.readString(Path.of("..", "rules", "loan-rules.json")));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @TestFactory
    Stream<DynamicTest> dueDates() { // FR-27
        return vectors.get("dueDate").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(),
                () -> assertThat(LoanRules.dueDate(date(c, "loanDate"), c.get("loanPeriodDays").asInt()))
                        .isEqualTo(date(c, "dueDate"))));
    }

    @TestFactory
    Stream<DynamicTest> overdue() { // glossary "Overdue"
        return vectors.get("overdue").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            Loan loan = loan(date(c, "dueDate"), null, 0, 14, 2);
            assertThat(loan.isOverdue(date(c, "today"))).isEqualTo(c.get("overdue").asBoolean());
            assertThat(loan.daysLate(date(c, "today"))).isEqualTo(c.get("daysLate").asLong());
        }));
    }

    @TestFactory
    Stream<DynamicTest> lending() { // FR-28, UC-7 step 3
        return vectors.get("lend").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            DomainException e = catchThrowableOfType(DomainException.class,
                    () -> LoanRules.checkCanLend(standing(c.get("patron")), c.get("borrowingLimit").asInt(),
                            CopyStatus.valueOf(c.get("copyStatus").asString()), c.get("heldForPatron").asBoolean()));
            assertRefusal(e, c.get("refusal"));
        }));
    }

    @TestFactory
    Stream<DynamicTest> renewals() { // FR-32, FR-33, decisions 4 and 5
        return vectors.get("renew").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            JsonNode l = c.get("loan");
            Loan loan = loan(date(l, "dueDate"), date(l, "returnDate"), l.get("renewalCount").asInt(),
                    l.get("loanPeriodDays").asInt(), l.get("maxRenewals").asInt());
            LocalDate[] result = new LocalDate[1];
            DomainException e = catchThrowableOfType(DomainException.class, () -> result[0] = LoanRules.renew(loan,
                    standing(c.get("patron")), c.get("reservationWaiting").asBoolean()));
            if (c.has("dueDate")) {
                assertThat(e).isNull();
                assertThat(result[0]).isEqualTo(date(c, "dueDate"));
            } else {
                assertRefusal(e, c.get("refusal"));
            }
        }));
    }

    @Test
    void theStandingCountsOnlyOverdueActiveLoans() { // decision 6
        Patron mehmet = mehmet();
        List<Loan> active = List.of(loan(LocalDate.parse("2026-11-15"), null, 0, 14, 2),
                loan(LocalDate.parse("2026-11-20"), null, 0, 14, 2));
        PatronStanding on16 = PatronStanding.of(mehmet, active, List.of(), LocalDate.parse("2026-11-16"), FIVE);
        assertThat(on16.activeLoans()).isEqualTo(2);
        assertThat(on16.overdueLoans()).isEqualTo(1);
        assertThat(on16.blocked()).isTrue();
        assertThat(PatronStanding.of(mehmet, active, List.of(), LocalDate.parse("2026-11-15"), FIVE).blocked())
                .isFalse();
    }

    @Test
    void theStandingCountsWhatIsStillOwed() { // FR-44, decision 6
        Patron mehmet = mehmet();
        LocalDate on = LocalDate.parse("2026-11-19");
        Fine late = Fine.issue(UUID.randomUUID(), UUID.randomUUID(), mehmet.id(), null, FineKind.LATE_RETURN,
                new BigDecimal("6"), on, Instant.EPOCH, 1);
        PatronStanding unpaid = PatronStanding.of(mehmet, List.of(), List.of(late), on, FIVE);
        assertThat(unpaid.unpaidFines()).isEqualByComparingTo("6");
        assertThat(unpaid.blocked()).isTrue();

        Fine partly = late.paid(new Payment(UUID.randomUUID(), late.id(), on, new BigDecimal("1.50"), Instant.EPOCH),
                Instant.EPOCH, 2);
        assertThat(PatronStanding.of(mehmet, List.of(), List.of(partly), on, FIVE).unpaidFines())
                .isEqualByComparingTo("4.50");
        assertThat(PatronStanding.of(mehmet, List.of(), List.of(partly), on, FIVE).blocked()).isFalse();
        Fine waived = late.waived("Courtesy", on, Instant.EPOCH, 3);
        assertThat(PatronStanding.of(mehmet, List.of(), List.of(waived), on, FIVE).unpaidFines()).isZero();
    }

    private static final BigDecimal FIVE = new BigDecimal("5");

    private static Patron mehmet() {
        return new Patron(UUID.randomUUID(), UUID.randomUUID(), new PatronData("Mehmet Kaya", null, "05321112233"),
                PatronStatus.ACTIVE, LocalDate.parse("2026-10-01"), Instant.EPOCH, Instant.EPOCH, 1);
    }

    // ------------------------------------------------------------------ helpers

    private static void assertRefusal(DomainException e, JsonNode expected) {
        if (expected == null || expected.isNull()) {
            assertThat(e).as("no refusal expected").isNull();
            return;
        }
        assertThat(e).as("refusal expected").isNotNull();
        assertThat(e.code().name()).isEqualTo(expected.get("code").asString());
        assertThat(e.getMessage()).isEqualTo(expected.get("message").asString());
        assertThat(e.hint()).isEqualTo(expected.get("hint").asString());
    }

    private static PatronStanding standing(JsonNode p) {
        return new PatronStanding("Mehmet Kaya", PatronStatus.valueOf(p.get("status").asString()),
                p.get("activeLoans").asInt(), p.get("overdueLoans").asInt(),
                p.has("unpaidFines") ? p.get("unpaidFines").decimalValue() : BigDecimal.ZERO,
                p.has("blockingThreshold") ? p.get("blockingThreshold").decimalValue() : FIVE);
    }

    private static Loan loan(LocalDate due, LocalDate returned, int renewals, int period, int maxRenewals) {
        return new Loan(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                due.minusDays(period), due, returned, renewals, false,
                new LoanTerms(period, maxRenewals, new BigDecimal("2.00"), 1, new BigDecimal("50.00")), Instant.EPOCH,
                Instant.EPOCH, 1);
    }

    private static LocalDate date(JsonNode c, String field) {
        JsonNode v = c.get(field);
        return v == null || v.isNull() ? null : LocalDate.parse(v.asString());
    }
}
