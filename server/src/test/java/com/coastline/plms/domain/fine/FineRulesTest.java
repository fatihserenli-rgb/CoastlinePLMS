package com.coastline.plms.domain.fine;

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
import com.coastline.plms.domain.loan.LoanTerms;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** The fine rules against the vectors shared with the devices (rules/fine-rules.json, NFR-12). */
class FineRulesTest {

    static final ObjectMapper json = JsonMapper.builder().build();
    static final JsonNode vectors = read();

    static JsonNode read() {
        try {
            return json.readTree(Files.readString(Path.of("..", "rules", "fine-rules.json")));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @TestFactory
    Stream<DynamicTest> lateFines() { // FR-41, UC-9
        return vectors.get("lateFine").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            LoanTerms terms = new LoanTerms(14, 2, c.get("dailyFineRate").decimalValue(),
                    c.get("gracePeriodDays").asInt(), c.get("maxFinePerLoan").decimalValue());
            LocalDate due = LocalDate.parse(c.get("dueDate").asString());
            LocalDate returned = LocalDate.parse(c.get("returnDate").asString());
            assertThat(FineRules.daysCharged(terms, due, returned)).isEqualTo(c.get("daysCharged").asLong());
            assertThat(FineRules.lateFine(terms, due, returned)).isEqualByComparingTo(c.get("amount").decimalValue());
        }));
    }

    @TestFactory
    Stream<DynamicTest> payments() { // FR-42, UC-12
        return vectors.get("payment").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            Fine fine = fine(c.get("fine"));
            BigDecimal pay = c.get("pay").decimalValue();
            DomainException e = catchThrowableOfType(DomainException.class, () -> FineRules.checkPayment(fine, pay));
            if (c.has("refusal")) {
                assertRefusal(e, c.get("refusal"));
                return;
            }
            assertThat(e).isNull();
            Fine paid = fine.paid(new Payment(UUID.randomUUID(), fine.id(), LocalDate.parse("2026-11-20"), pay,
                    Instant.EPOCH), Instant.EPOCH, 2);
            assertThat(paid.outstandingAmount())
                    .isEqualByComparingTo(c.get("result").get("outstandingAmount").decimalValue());
            assertThat(paid.status().name()).isEqualTo(c.get("result").get("status").asString());
        }));
    }

    @TestFactory
    Stream<DynamicTest> waivers() { // FR-43, UC-12 2b
        return vectors.get("waiver").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            Fine fine = fine(c.get("fine"));
            String[] reason = new String[1];
            DomainException e = catchThrowableOfType(DomainException.class,
                    () -> reason[0] = FineRules.checkWaiver(fine, c.get("reason").asString()));
            if (c.has("refusal")) {
                assertRefusal(e, c.get("refusal"));
            } else {
                assertThat(e).isNull();
                assertThat(reason[0]).isEqualTo(c.get("result").get("reason").asString());
                Fine waived = fine.waived(reason[0], LocalDate.parse("2026-11-20"), Instant.EPOCH, 2);
                assertThat(waived.status()).isEqualTo(FineStatus.WAIVED);
                assertThat(waived.owed()).isZero();
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> replacementFines() { // FR-45
        return vectors.get("replacement").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(),
                () -> {
                    BigDecimal[] result = new BigDecimal[1];
                    DomainException e = catchThrowableOfType(DomainException.class,
                            () -> result[0] = FineRules.checkReplacementAmount(c.get("amount").decimalValue()));
                    if (c.has("refusal")) {
                        assertRefusal(e, c.get("refusal"));
                    } else {
                        assertThat(e).isNull();
                        assertThat(result[0]).isEqualByComparingTo(c.get("result").decimalValue());
                    }
                }));
    }

    @Test
    void amountsAreShownInLira() { // NFR-4
        assertThat(Money.format(new BigDecimal("6"))).isEqualTo("6,00 TL");
        assertThat(Money.format(new BigDecimal("1234.5"))).isEqualTo("1234,50 TL");
    }

    @Test
    void theFineKeepsItsPayments() {
        Fine fine = fine(json.readTree("{\"amount\":6,\"outstandingAmount\":6,\"status\":\"UNPAID\"}"));
        Fine once = fine.paid(new Payment(UUID.randomUUID(), fine.id(), LocalDate.parse("2026-11-20"),
                new BigDecimal("2"), Instant.EPOCH), Instant.EPOCH, 2);
        Fine twice = once.paid(new Payment(UUID.randomUUID(), fine.id(), LocalDate.parse("2026-11-21"),
                new BigDecimal("4"), Instant.EPOCH), Instant.EPOCH, 3);
        assertThat(twice.payments()).hasSize(2);
        assertThat(twice.status()).isEqualTo(FineStatus.PAID);
        assertThat(twice.closedDate()).isEqualTo(LocalDate.parse("2026-11-21"));
        assertThat(once.closedDate()).isNull();
    }

    private static Fine fine(JsonNode f) {
        return new Fine(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), null, FineKind.LATE_RETURN,
                f.get("amount").decimalValue(), f.get("outstandingAmount").decimalValue(),
                LocalDate.parse("2026-11-19"), FineStatus.valueOf(f.get("status").asString()), null, null, List.of(),
                Instant.EPOCH, Instant.EPOCH, 1);
    }

    private static void assertRefusal(DomainException e, JsonNode expected) {
        assertThat(e).as("refusal expected").isNotNull();
        assertThat(e.code().name()).isEqualTo(expected.get("code").asString());
        assertThat(e.getMessage()).isEqualTo(expected.get("message").asString());
        assertThat(e.hint()).isEqualTo(expected.get("hint").asString());
    }
}
