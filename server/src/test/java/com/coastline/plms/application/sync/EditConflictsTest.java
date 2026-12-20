package com.coastline.plms.application.sync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.util.Set;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** FR-81: which changed fields conflict with a change of another device. */
class EditConflictsTest {

    static final ObjectMapper json = JsonMapper.builder().build();
    static final Set<String> FIELDS = Set.of("title", "genre", "tags", "dailyFineRate", "email", "year");

    private static JsonNode j(String s) {
        return json.readTree(s);
    }

    @Test
    void aFieldChangedDifferentlyOnTheOtherDeviceConflicts() {
        var found = EditConflicts.find(j("{\"title\":\"Dune (1965)\",\"genre\":null}"),
                j("{\"title\":\"Dune – Deluxe\",\"genre\":\"SF\"}"), j("{\"title\":\"Dune\",\"genre\":null}"), FIELDS);
        assertThat(found).hasSize(1);
        assertThat(found.get(0).field()).isEqualTo("title");
        assertThat(found.get(0).mine().asString()).isEqualTo("Dune – Deluxe");
        assertThat(found.get(0).theirs().asString()).isEqualTo("Dune (1965)");
    }

    @Test
    void noConflictWhenNothingChangedInBetweenOrBothMadeTheSameChange() {
        assertThat(EditConflicts.find(j("{\"title\":\"Dune\"}"), j("{\"title\":\"X\"}"), j("{\"title\":\"Dune\"}"),
                FIELDS)).isEmpty();
        assertThat(EditConflicts.find(j("{\"title\":\"X\"}"), j("{\"title\":\" X \"}"), j("{\"title\":\"Dune\"}"),
                FIELDS)).isEmpty();
    }

    @Test
    void valuesAreComparedByMeaning() {
        assertThat(EditConflicts.same("dailyFineRate", j("2.00"), j("2"))).isTrue();
        assertThat(EditConflicts.same("dailyFineRate", j("\"2.5\""), j("2.50"))).isTrue();
        assertThat(EditConflicts.same("email", j("\"MEHMET@example.com\""), j("\"mehmet@example.com\""))).isTrue();
        assertThat(EditConflicts.same("title", j("\"Dune\""), j("\"dune\""))).isFalse();
        assertThat(EditConflicts.same("genre", j("null"), j("\"  \""))).isTrue();
        assertThat(EditConflicts.same("tags", j("[\"sci-fi\",\"classic\"]"), j("[\"sci-fi\",\"classic\"]"))).isTrue();
        assertThat(EditConflicts.same("tags", j("[\"sci-fi\"]"), j("[\"sci-fi\",\"classic\"]"))).isFalse();
    }

    @Test
    void withoutBeforeOrForUnknownFieldsNothingIsChecked() {
        assertThat(EditConflicts.find(j("{\"title\":\"A\"}"), j("{\"title\":\"B\"}"), null, FIELDS)).isEmpty();
        assertThat(EditConflicts.find(j("{\"x\":\"A\"}"), j("{\"x\":\"B\"}"), j("{\"x\":\"C\"}"), FIELDS)).isEmpty();
    }

    @Test
    void theExceptionCarriesBothVersions() {
        ConflictException e = catchThrowableOfType(ConflictException.class,
                () -> EditConflicts.check("The patron Mehmet Kaya", j("{\"email\":\"a@x.com\"}"),
                        j("{\"email\":\"b@x.com\"}"), j("{\"email\":null}"), FIELDS));
        assertThat(e.getMessage()).isEqualTo("The patron Mehmet Kaya was changed on another device in the meantime.");
        assertThat(e.hint()).isEqualTo("Choose the version to keep.");
        assertThat(e.details()).containsEntry("kind", "EDIT");
    }
}
