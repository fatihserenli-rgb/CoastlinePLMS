package com.coastline.plms.domain.list;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import com.coastline.plms.domain.DomainException;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** The custom list rules against the vectors shared with the devices (rules/list-rules.json, NFR-12). */
class ListRulesTest {

    static final ObjectMapper json = JsonMapper.builder().build();
    static final JsonNode vectors = read();

    static JsonNode read() {
        try {
            return json.readTree(Files.readString(Path.of("..", "rules", "list-rules.json")));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @TestFactory
    Stream<DynamicTest> names() { // FR-55, UC-14 1a
        return vectors.get("name").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            Set<String> existing = c.get("existing").valueStream().map(n -> ListRules.nameKey(n.asString()))
                    .collect(Collectors.toSet());
            String[] result = new String[1];
            DomainException e = catchThrowableOfType(DomainException.class, () -> {
                result[0] = ListRules.cleanName(c.get("input").asString());
                ListRules.checkNameFree(result[0], existing);
            });
            if (c.has("refusal")) {
                assertThat(e).isNotNull();
                assertThat(e.code().name()).isEqualTo(c.get("refusal").get("code").asString());
                assertThat(e.getMessage()).isEqualTo(c.get("refusal").get("message").asString());
                assertThat(e.hint()).isEqualTo(c.get("refusal").get("hint").asString());
            } else {
                assertThat(e).isNull();
                assertThat(result[0]).isEqualTo(c.get("result").asString());
            }
        }));
    }

    @TestFactory
    Stream<DynamicTest> reorder() { // FR-58
        return vectors.get("reorder").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            Map<String, UUID> ids = new HashMap<>();
            java.util.function.Function<JsonNode, List<UUID>> uuids = arr -> arr.valueStream()
                    .map(n -> ids.computeIfAbsent(n.asString(), k -> UUID.randomUUID())).toList();
            List<UUID> current = uuids.apply(c.get("current"));
            List<UUID> wanted = uuids.apply(c.get("wanted"));
            assertThat(ListRules.reorder(current, wanted)).isEqualTo(uuids.apply(c.get("result")));
        }));
    }
}
