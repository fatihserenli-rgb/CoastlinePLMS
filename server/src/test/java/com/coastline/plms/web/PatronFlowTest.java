package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.domain.patron.OpenObligations;
import com.coastline.plms.support.TestAccounts;
import com.coastline.plms.support.TestSupportConfiguration;
import com.coastline.plms.support.TestSupportConfiguration.FakeObligations;
import com.coastline.plms.support.TestSupportConfiguration.RecordingMailGateway;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** UC-2 Manage Patron Accounts (FR-4 – FR-7) and UC-18 Configure Library Policy (FR-65) through the sync interface. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class PatronFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    FakeObligations obligations;
    @Autowired
    ObjectMapper json;

    Cookie device;
    UUID mehmet;

    @BeforeEach
    void librarian() throws Exception {
        device = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        mehmet = UUID.randomUUID();
        assertApplied(push(cmd("AddPatron",
                "{\"id\":\"%s\",\"name\":\"Mehmet Kaya\",\"email\":\"Mehmet@Example.com\"}".formatted(mehmet))));
    }

    @Test
    void aNewPatronIsActive() throws Exception { // FR-4
        JsonNode p = latest("patron", mehmet);
        assertThat(p.get("name").asString()).isEqualTo("Mehmet Kaya");
        assertThat(p.get("email").asString()).isEqualTo("mehmet@example.com");
        assertThat(p.get("status").asString()).isEqualTo("ACTIVE");
        assertThat(p.get("registrationDate").asString()).matches("\\d{4}-\\d{2}-\\d{2}");
    }

    @Test
    void aPatronWithoutContactOrWithAUsedEmailIsRefused() throws Exception { // UC-2 3a
        JsonNode r = push(cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Zeynep\"}".formatted(UUID.randomUUID())));
        assertThat(r.get(0).get("status").asString()).isEqualTo("REJECTED");
        assertThat(r.get(0).get("message").asString()).isEqualTo("Enter an e-mail address or a phone number (at least one).");

        r = push(cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Zeynep\",\"email\":\"mehmet@example.com\"}"
                .formatted(UUID.randomUUID())));
        assertThat(r.get(0).get("message").asString())
                .isEqualTo("Another patron (Mehmet Kaya) already uses the e-mail address mehmet@example.com.");
    }

    @Test
    void changesKeepTheOtherDetails() throws Exception { // FR-5
        assertApplied(push(cmd("UpdatePatron",
                "{\"id\":\"%s\",\"changes\":{\"phone\":\"0532 123 45 67\"}}".formatted(mehmet))));
        JsonNode p = latest("patron", mehmet);
        assertThat(p.get("phone").asString()).isEqualTo("0532 123 45 67");
        assertThat(p.get("email").asString()).isEqualTo("mehmet@example.com");

        // the e-mail address can be removed now that there is a phone number, but not both
        assertApplied(push(cmd("UpdatePatron", "{\"id\":\"%s\",\"changes\":{\"email\":null}}".formatted(mehmet))));
        JsonNode r = push(cmd("UpdatePatron", "{\"id\":\"%s\",\"changes\":{\"phone\":\"\"}}".formatted(mehmet)));
        assertThat(r.get(0).get("status").asString()).isEqualTo("REJECTED");
    }

    @Test
    void deactivationAndReactivation() throws Exception { // FR-6, roadmap decision 12
        assertApplied(push(cmd("DeactivatePatron", "{\"id\":\"%s\"}".formatted(mehmet))));
        assertThat(latest("patron", mehmet).get("status").asString()).isEqualTo("DEACTIVATED");
        assertApplied(push(cmd("ReactivatePatron", "{\"id\":\"%s\"}".formatted(mehmet))));
        assertThat(latest("patron", mehmet).get("status").asString()).isEqualTo("ACTIVE");
    }

    @Test
    void openLoansAndFinesPreventDeactivation() throws Exception { // FR-7
        obligations.set(mehmet, new OpenObligations(List.of("Dune (copy 1), due 15.11.2026"),
                List.of("Late return of Dune: 6,00 TL")));
        JsonNode r = push(cmd("DeactivatePatron", "{\"id\":\"%s\"}".formatted(mehmet)));
        assertThat(r.get(0).get("status").asString()).isEqualTo("REJECTED");
        assertThat(r.get(0).get("code").asString()).isEqualTo("NOT_ALLOWED");
        assertThat(r.get(0).get("message").asString())
                .isEqualTo("Mehmet Kaya cannot be deactivated: 1 active loan and 1 unpaid fine.");
        assertThat(latest("patron", mehmet).get("status").asString()).isEqualTo("ACTIVE");
        obligations.set(mehmet, OpenObligations.NONE);
    }

    @Test
    void thePolicyIsChangedAndValidated() throws Exception { // UC-18, FR-65
        assertApplied(push(cmd("UpdatePolicy", "{\"changes\":{\"loanPeriodDays\":21,\"dailyFineRate\":2.5}}")));
        JsonNode policy = latestOfType("libraryPolicy");
        assertThat(policy.get("loanPeriodDays").asInt()).isEqualTo(21);
        assertThat(policy.get("dailyFineRate").asDouble()).isEqualTo(2.5);
        assertThat(policy.get("borrowingLimit").asInt()).isEqualTo(5); // unchanged

        JsonNode r = push(cmd("UpdatePolicy", "{\"changes\":{\"maxFinePerLoan\":1}}"));
        assertThat(r.get(0).get("status").asString()).isEqualTo("REJECTED");
        assertThat(r.get(0).get("message").asString())
                .isEqualTo("The maximum fine per loan cannot be lower than the daily fine.");
        assertThat(latestOfType("libraryPolicy").get("maxFinePerLoan").asDouble()).isEqualTo(50.0);
    }

    // ------------------------------------------------------------------ helpers

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload
                + ",\"createdAt\":\"2026-11-10T09:00:00Z\"}";
    }

    private JsonNode push(String... commands) throws Exception {
        String res = mvc.perform(json(post("/api/sync/push"), "{\"commands\":[" + String.join(",", commands) + "]}")
                .cookie(device)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(res).get("results");
    }

    private static void assertApplied(JsonNode results) {
        for (JsonNode r : results) {
            assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("APPLIED");
        }
    }

    private JsonNode changes() throws Exception {
        return json.readTree(mvc.perform(get("/api/sync/pull").param("since", "0").cookie(device))
                .andReturn().getResponse().getContentAsString()).get("changes");
    }

    private JsonNode latest(String type, UUID id) throws Exception {
        JsonNode found = null;
        for (JsonNode c : changes()) {
            if (c.get("type").asString().equals(type) && c.get("id").asString().equals(id.toString())) {
                found = c.get("data");
            }
        }
        assertThat(found).as(type + " " + id).isNotNull();
        return found;
    }

    private JsonNode latestOfType(String type) throws Exception {
        JsonNode found = null;
        for (JsonNode c : changes()) {
            if (c.get("type").asString().equals(type)) {
                found = c.get("data");
            }
        }
        assertThat(found).isNotNull();
        return found;
    }
}
