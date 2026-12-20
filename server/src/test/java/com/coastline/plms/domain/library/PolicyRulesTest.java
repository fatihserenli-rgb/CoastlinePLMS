package com.coastline.plms.domain.library;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Stream;

import com.coastline.plms.domain.DomainException;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** The policy rules against the vectors shared with the devices (rules/policy-validation.json). */
class PolicyRulesTest {

    static final ObjectMapper json = JsonMapper.builder().build();

    @TestFactory
    Stream<DynamicTest> sharedVectors() throws Exception {
        JsonNode vectors = json.readTree(Files.readString(Path.of("..", "rules", "policy-validation.json")));
        return vectors.get("cases").valueStream().map(c -> DynamicTest.dynamicTest(c.get("name").asString(), () -> {
            ObjectNode policy = ((ObjectNode) vectors.get("defaults")).deepCopy();
            policy.setAll((ObjectNode) c.get("change"));
            Map<String, String> expected = new LinkedHashMap<>();
            c.get("errors").properties().forEach(e -> expected.put(e.getKey(), e.getValue().asString()));
            assertThat(PolicyRules.errors(json.treeToValue(policy, LibraryPolicy.class))).isEqualTo(expected);
        }));
    }

    @Test
    void theDefaultPolicyIsValidAndAnInvalidOneIsRefusedWithAllFields() {
        PolicyRules.check(LibraryPolicy.defaults());
        LibraryPolicy wrong = new LibraryPolicy(0, 2, 5, LibraryPolicy.defaults().dailyFineRate(), 1,
                LibraryPolicy.defaults().maxFinePerLoan(), LibraryPolicy.defaults().blockingThreshold(), 99, 2, 7);
        assertThatThrownBy(() -> PolicyRules.check(wrong)).isInstanceOf(DomainException.class)
                .hasMessage("The loan period must be between 1 and 365 days.")
                .satisfies(e -> assertThat(((DomainException) e).details().get("fields"))
                        .asInstanceOf(org.assertj.core.api.InstanceOfAssertFactories.MAP)
                        .containsKeys("loanPeriodDays", "holdPeriodDays"));
    }
}
