package com.coastline.plms.domain.progress;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.stream.Stream;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.catalog.MediaKind;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** The progress rules against the vectors shared with the devices (rules/progress-rules.json, NFR-12). */
class ProgressRulesTest {

    static final ObjectMapper json = JsonMapper.builder().build();
    static final JsonNode vectors = read();

    static JsonNode read() {
        try {
            return json.readTree(Files.readString(Path.of("..", "rules", "progress-rules.json")));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static Integer intOrNull(JsonNode c, String field) {
        return c.hasNonNull(field) ? c.get(field).asInt() : null;
    }

    @TestFactory
    Stream<DynamicTest> sessions() { // FR-59 – FR-63, FR-75
        return vectors.get("session").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            int position = c.get("position").asInt();
            ProgressStatus status = c.has("status") ? ProgressStatus.valueOf(c.get("status").asString())
                    : position == 0 ? ProgressStatus.NOT_STARTED : ProgressStatus.IN_PROGRESS;
            LocalDate date = LocalDate.parse(c.has("date") ? c.get("date").asString() : "2026-11-11");
            LocalDate today = LocalDate.parse(c.has("today") ? c.get("today").asString() : "2026-11-11");
            ProgressRules.Logged[] result = new ProgressRules.Logged[1];
            DomainException e = catchThrowableOfType(DomainException.class,
                    () -> result[0] = ProgressRules.log(MediaKind.valueOf(c.get("kind").asString()),
                            intOrNull(c, "total"), position, status, intOrNull(c, "amount"),
                            intOrNull(c, "durationMinutes"), c.hasNonNull("sections") ? c.get("sections").asString()
                                    : null, date, today));
            if (c.has("refusal")) {
                assertThat(e).isNotNull();
                assertThat(e.code().name()).isEqualTo(c.get("refusal").get("code").asString());
                assertThat(e.getMessage()).isEqualTo(c.get("refusal").get("message").asString());
                assertThat(e.hint()).isEqualTo(c.get("refusal").get("hint").asString());
            } else {
                assertThat(e).isNull();
                JsonNode r = c.get("result");
                assertThat(result[0]).isEqualTo(new ProgressRules.Logged(r.get("counted").asInt(),
                        r.get("position").asInt(), ProgressStatus.valueOf(r.get("status").asString()),
                        r.get("capped").asBoolean(), intOrNull(r, "milestone")));
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> percent() { // FR-61
        return vectors.get("percent").valueStream().map(c -> DynamicTest.dynamicTest(
                c.get("position").asInt() + " of " + c.get("total").asInt(),
                () -> assertThat(ProgressRules.percent(c.get("position").asInt(), c.get("total").asInt()))
                        .isEqualTo(c.get("percent").asInt())));
    }

    @Test
    void theReviewIsTrimmedAndLimited() { // FR-63
        assertThat(ProgressRules.cleanReview("  A wonderful book.  ")).isEqualTo("A wonderful book.");
        assertThat(ProgressRules.cleanReview("   ")).isNull();
        DomainException e = catchThrowableOfType(DomainException.class,
                () -> ProgressRules.cleanReview("x".repeat(2001)));
        assertThat(e.getMessage()).isEqualTo("The review can have at most 2000 characters.");
    }
}
