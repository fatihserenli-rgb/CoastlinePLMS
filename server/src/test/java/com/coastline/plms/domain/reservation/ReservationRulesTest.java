package com.coastline.plms.domain.reservation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import java.util.stream.Stream;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.patron.PatronStatus;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** The reservation rules against the vectors shared with the devices (rules/reservation-rules.json, NFR-12). */
class ReservationRulesTest {

    static final ObjectMapper json = JsonMapper.builder().build();
    static final JsonNode vectors = read();

    static JsonNode read() {
        try {
            return json.readTree(Files.readString(Path.of("..", "rules", "reservation-rules.json")));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @TestFactory
    Stream<DynamicTest> reserving() { // FR-36, FR-37, UC-11 step 2
        return vectors.get("reserve").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            JsonNode open = c.get("openReservation");
            ReservationRules.Request r = new ReservationRules.Request("Zeynep Arslan",
                    PatronStatus.valueOf(c.get("patronStatus").asString()), "Dune", c.get("copyAvailable").asBoolean(),
                    c.get("patronHasLoan").asBoolean(),
                    open == null || open.isNull() ? null : ReservationStatus.valueOf(open.asString()),
                    c.get("queuePosition").asInt());
            DomainException e = catchThrowableOfType(DomainException.class, () -> ReservationRules.checkCanReserve(r));
            JsonNode expected = c.get("refusal");
            if (expected == null || expected.isNull()) {
                assertThat(e).isNull();
                return;
            }
            assertThat(e).isNotNull();
            assertThat(e.code().name()).isEqualTo(expected.get("code").asString());
            assertThat(e.getMessage()).isEqualTo(expected.get("message").asString());
            assertThat(e.hint()).isEqualTo(expected.get("hint").asString());
        }));
    }

    @TestFactory
    Stream<DynamicTest> holdExpiry() { // FR-38
        return vectors.get("holdExpiry").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(),
                () -> assertThat(ReservationRules.holdExpiry(LocalDate.parse(c.get("today").asString()),
                        c.get("holdPeriodDays").asInt())).isEqualTo(LocalDate.parse(c.get("holdExpiryDate").asString()))));
    }

    @TestFactory
    Stream<DynamicTest> expired() { // FR-39
        return vectors.get("expired").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            Reservation ready = new Reservation(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                    UUID.randomUUID(), LocalDate.parse("2026-11-08"), Instant.EPOCH, ReservationStatus.READY,
                    UUID.randomUUID(), LocalDate.parse(c.get("holdExpiryDate").asString()), null, Instant.EPOCH,
                    Instant.EPOCH, 1);
            assertThat(ready.holdExpired(LocalDate.parse(c.get("today").asString())))
                    .isEqualTo(c.get("expired").asBoolean());
        }));
    }
}
