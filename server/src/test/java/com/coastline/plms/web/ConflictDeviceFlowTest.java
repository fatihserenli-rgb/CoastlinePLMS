package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.support.TestAccounts;
import com.coastline.plms.support.TestSupportConfiguration;
import com.coastline.plms.support.TestSupportConfiguration.MutableClock;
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

/**
 * UC-23 4a / FR-81 (conflicting changes of two devices) and UC-24 / FR-82 (device list, signing a device out). The
 * laptop and the phone are two sessions of the same account.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class ConflictDeviceFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;
    @Autowired
    MutableClock clock;

    String email;
    Cookie laptop;
    Cookie phone;
    UUID dune = UUID.randomUUID();
    UUID dune1 = UUID.randomUUID();
    UUID mehmet = UUID.randomUUID();
    UUID elif = UUID.randomUUID();

    @BeforeEach
    void library() throws Exception {
        email = TestAccounts.newEmail();
        laptop = TestAccounts.newLibrarian(mvc, mails, email);
        phone = TestAccounts.login(mvc, email);
        assertApplied(push(laptop, cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"Dune","authors":["Frank Herbert"]},
                 "firstCopy":{"id":"%s","shelfLocation":"A3","condition":"GOOD"}}""".formatted(dune, dune1)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Mehmet Kaya\",\"email\":\"mehmet@example.com\"}"
                        .formatted(mehmet)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Elif Şahin\",\"phone\":\"0532 000 00 00\"}".formatted(elif))));
        copyVersionAtStart = lastChange(dune1).get("version").asLong();
    }

    /** the version of copy 1 that both devices saw before they went offline */
    long copyVersionAtStart;

    @Test
    void theSameFieldChangedOnTwoDevicesIsAConflict() throws Exception { // FR-81, UC-23 4a
        // both devices saw the title "Dune"; the laptop synchronises first
        assertApplied(push(laptop, update(dune, "{\"title\":\"Dune (1965)\"}", "{\"title\":\"Dune\"}")));
        String fromPhone = update(dune, "{\"title\":\"Dune – Deluxe\",\"genre\":\"Science fiction\"}",
                "{\"title\":\"Dune\",\"genre\":null}");
        JsonNode r = push(phone, fromPhone).get(0);
        assertThat(r.get("status").asString()).isEqualTo("CONFLICT");
        assertThat(r.get("message").asString()).isEqualTo("“Dune (1965)” was changed on another device in the meantime.");
        assertThat(r.get("hint").asString()).isEqualTo("Choose the version to keep.");
        JsonNode fields = r.get("details").get("fields");
        assertThat(r.get("details").get("kind").asString()).isEqualTo("EDIT");
        assertThat(fields).hasSize(1); // the genre was changed only on the phone: no conflict
        assertThat(fields.get(0).get("field").asString()).isEqualTo("title");
        assertThat(fields.get(0).get("mine").asString()).isEqualTo("Dune – Deluxe");
        assertThat(fields.get(0).get("theirs").asString()).isEqualTo("Dune (1965)");
        // nothing of the conflicting change was applied
        assertThat(item(dune).get("title").asString()).isEqualTo("Dune (1965)");
        assertThat(item(dune).get("genre").isNull()).isTrue();
        // the same command sent again gets the same answer (the connection broke before the answer arrived)
        JsonNode again = mvc.perform(json(post("/api/sync/push"), "{\"commands\":[" + fromPhone + "]}")
                .cookie(phone)).andReturn().getResponse().getContentAsString().transform(this::read).get("results")
                .get(0);
        assertThat(again.get("status").asString()).isEqualTo("CONFLICT");
        assertThat(again.get("details").get("fields").get(0).get("theirs").asString()).isEqualTo("Dune (1965)");

        // "Keep this device's version": the phone sends its change again with the values it now knows
        assertApplied(push(phone, update(dune, "{\"title\":\"Dune – Deluxe\",\"genre\":\"Science fiction\"}",
                "{\"title\":\"Dune (1965)\",\"genre\":null}")));
        assertThat(item(dune).get("title").asString()).isEqualTo("Dune – Deluxe");
        assertThat(item(dune).get("genre").asString()).isEqualTo("Science fiction");
    }

    @Test
    void differentFieldsAndTheSameValueAreNoConflict() throws Exception { // FR-15, FR-81
        assertApplied(push(laptop, update(dune, "{\"genre\":\"Science fiction\"}", "{\"genre\":null}")));
        assertApplied(push(phone, update(dune, "{\"year\":1965}", "{\"year\":null}")));
        // both devices made the same change
        assertApplied(push(laptop, update(dune, "{\"language\":\"English\"}", "{\"language\":null}")));
        assertApplied(push(phone, update(dune, "{\"language\":\" English \"}", "{\"language\":null}")));
        JsonNode i = item(dune);
        assertThat(i.get("genre").asString()).isEqualTo("Science fiction");
        assertThat(i.get("year").asInt()).isEqualTo(1965);
        // a device without "before" (older version) simply overwrites, as before step 13
        assertApplied(push(phone, cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"genre\":\"SF\"}}".formatted(dune))));
    }

    @Test
    void patronsCopiesAndThePolicy() throws Exception { // FR-81 for the other edits
        assertApplied(push(laptop, cmd("UpdatePatron", """
                {"id":"%s","changes":{"phone":"0532 111 22 33"},"before":{"phone":null}}""".formatted(mehmet))));
        assertConflict(push(phone, cmd("UpdatePatron", """
                {"id":"%s","changes":{"phone":"0555 999 88 77"},"before":{"phone":null}}""".formatted(mehmet))),
                "The patron Mehmet Kaya was changed on another device in the meantime.");
        // e-mail addresses are compared without case
        assertApplied(push(phone, cmd("UpdatePatron", """
                {"id":"%s","changes":{"name":"Mehmet K."},"before":{"email":"MEHMET@example.com","name":"Mehmet Kaya"}}"""
                .formatted(mehmet))));

        assertApplied(push(laptop, cmd("UpdateCopy", """
                {"id":"%s","changes":{"shelfLocation":"B1"},"before":{"shelfLocation":"A3"}}""".formatted(dune1))));
        assertConflict(push(phone, cmd("UpdateCopy", """
                {"id":"%s","changes":{"shelfLocation":"C7"},"before":{"shelfLocation":"A3"}}""".formatted(dune1))),
                "A copy of “Dune” was changed on another device in the meantime.");

        UUID library = UUID.fromString(json.readTree(mvc.perform(get("/api/auth/me").cookie(laptop)).andReturn()
                .getResponse().getContentAsString()).get("library").get("id").asString());
        // 2 and 2.00 are the same daily fine rate
        assertApplied(push(laptop, cmd("UpdatePolicy", """
                {"id":"%s","changes":{"loanPeriodDays":21},"before":{"loanPeriodDays":14,"dailyFineRate":2}}"""
                .formatted(library))));
        assertConflict(push(phone, cmd("UpdatePolicy", """
                {"id":"%s","changes":{"loanPeriodDays":7},"before":{"loanPeriodDays":14}}""".formatted(library))),
                "The library policy was changed on another device in the meantime.");
    }

    @Test
    void twoDevicesLendTheSameCopyOffline() throws Exception { // FR-81, roadmap step 13
        UUID onLaptop = UUID.randomUUID();
        UUID onPhone = UUID.randomUUID();
        assertApplied(push(laptop, lend(onLaptop, mehmet, null)));
        JsonNode r = push(phone, lend(onPhone, elif, null)).get(0);
        assertThat(r.get("status").asString()).isEqualTo("CONFLICT");
        assertThat(r.get("message").asString()).isEqualTo("Dune (copy 1) was lent to Mehmet Kaya on another device in the meantime.");
        JsonNode d = r.get("details");
        assertThat(d.get("kind").asString()).isEqualTo("LOAN");
        assertThat(d.get("loanId").asString()).isEqualTo(onLaptop.toString());
        assertThat(d.get("patronName").asString()).isEqualTo("Mehmet Kaya");
        assertThat(d.get("myPatronName").asString()).isEqualTo("Elif Şahin");
        assertThat(d.get("dueDate").asString()).isNotBlank();

        // "Keep this device's version": the loan of the laptop is cancelled, the copy is lent to Elif
        assertApplied(push(phone, lend(onPhone, elif, onLaptop)));
        JsonNode cancelled = lastChange(onLaptop);
        assertThat(cancelled.get("deleted").asBoolean()).isTrue();
        JsonNode kept = lastChange(onPhone);
        assertThat(kept.get("deleted").asBoolean()).isFalse();
        assertThat(kept.get("data").get("patronId").asString()).isEqualTo(elif.toString());
        assertThat(lastChange(dune1).get("data").get("status").asString()).isEqualTo("ON_LOAN");
        List<String> history = changes(laptop).stream().filter(c -> c.get("type").asString().equals("copyEvent"))
                .map(c -> c.get("data").get("description").asString()).toList();
        assertThat(history).anyMatch(h -> h.startsWith("Loan to Mehmet Kaya cancelled"));
        // Mehmet has no loan any more: he can borrow again (FR-28)
        assertApplied(push(laptop, cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"GOOD\"}"
                .formatted(UUID.randomUUID(), dune))));
    }

    @Test
    void aCopyKnownToBeOnLoanIsRefusedAsBefore() throws Exception { // FR-28: no conflict without a change in between
        assertApplied(push(laptop, lend(UUID.randomUUID(), mehmet, null)));
        long now = lastChange(dune1).get("version").asLong();
        JsonNode r = push(phone, cmd("LendCopy", "{\"id\":\"%s\",\"copyId\":\"%s\",\"patronId\":\"%s\",\"copyVersion\":%d}"
                .formatted(UUID.randomUUID(), dune1, elif, now))).get(0);
        assertThat(r.get("status").asString()).isEqualTo("REJECTED");
        assertThat(r.get("message").asString()).isEqualTo("The copy is already on loan.");
    }

    @Test
    void bothDevicesLendTheCopyToTheSamePatron() throws Exception { // FR-81: nothing to choose
        assertApplied(push(laptop, lend(UUID.randomUUID(), mehmet, null)));
        assertApplied(push(phone, lend(UUID.randomUUID(), mehmet, null)));
        long loans = changes(laptop).stream().filter(c -> c.get("type").asString().equals("loan")).count();
        assertThat(loans).isEqualTo(1);
    }

    @Test
    void theDeviceListAndSigningADeviceOut() throws Exception { // FR-82, UC-24
        mvc.perform(get("/api/sync/pull").param("since", "0").cookie(laptop)).andExpect(status().isOk());
        JsonNode list = devices(laptop);
        assertThat(list).hasSize(2);
        JsonNode me = list.valueStream().filter(d -> d.get("current").asBoolean()).findFirst().orElseThrow();
        assertThat(me.get("lastSyncedAt").isNull()).isFalse(); // UC-23 step 5
        assertThat(me.get("name").asString()).isNotBlank();
        assertThat(me.get("platform").asString()).isNotBlank();
        JsonNode other = list.valueStream().filter(d -> !d.get("current").asBoolean()).findFirst().orElseThrow();

        // UC-24 step 3–4: the phone is signed out; at its next request it learns it and removes its data
        mvc.perform(delete("/api/devices/" + other.get("id").asString()).header("X-PLMS-Client", "test")
                .cookie(laptop)).andExpect(status().isNoContent());
        JsonNode answer = read(mvc.perform(get("/api/sync/pull").param("since", "0").cookie(phone))
                .andExpect(status().isUnauthorized()).andReturn().getResponse().getContentAsString());
        assertThat(answer.get("code").asString()).isEqualTo("SIGNED_OUT");
        assertThat(answer.get("message").asString()).isEqualTo("This device was signed out from another device.");
        assertThat(devices(laptop)).hasSize(1);
        mvc.perform(delete("/api/devices/" + other.get("id").asString()).header("X-PLMS-Client", "test")
                .cookie(laptop)).andExpect(status().isNotFound());

        // a normal logout is not "signed out from another device"
        Cookie tablet = TestAccounts.login(mvc, email);
        mvc.perform(post("/api/auth/logout").header("X-PLMS-Client", "test").cookie(tablet));
        assertThat(read(mvc.perform(get("/api/sync/pull").param("since", "0").cookie(tablet)).andReturn().getResponse()
                .getContentAsString()).get("code").asString()).isEqualTo("UNAUTHENTICATED");

        // another account cannot sign out the devices of this one
        Cookie stranger = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        mvc.perform(delete("/api/devices/" + me.get("id").asString()).header("X-PLMS-Client", "test")
                .cookie(stranger)).andExpect(status().isNotFound());
    }

    // ------------------------------------------------------------------ helpers

    private static String update(UUID item, String changes, String before) {
        return cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":%s,\"before\":%s}".formatted(item, changes, before));
    }

    /** As the device sends it: with the version of the copy it saw when the copy was Available (FR-81). */
    private String lend(UUID loan, UUID patron, UUID replace) {
        return cmd("LendCopy", ("{\"id\":\"%s\",\"copyId\":\"%s\",\"patronId\":\"%s\",\"copyVersion\":%d,"
                + "\"replaceLoanId\":%s}").formatted(loan, dune1, patron, copyVersionAtStart,
                        replace == null ? "null" : "\"" + replace + "\""));
    }

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    private JsonNode read(String s) {
        return json.readTree(s);
    }

    private JsonNode push(Cookie device, String... commands) throws Exception {
        clock.advance(java.time.Duration.ofMillis(10));
        String res = mvc.perform(json(post("/api/sync/push"), "{\"commands\":[" + String.join(",", commands) + "]}")
                .cookie(device)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return read(res).get("results");
    }

    private static void assertApplied(JsonNode results) {
        for (JsonNode r : results) {
            assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("APPLIED");
        }
    }

    private static void assertConflict(JsonNode results, String message) {
        JsonNode r = results.get(0);
        assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("CONFLICT");
        assertThat(r.get("message").asString()).isEqualTo(message);
    }

    private List<JsonNode> changes(Cookie device) throws Exception {
        return read(mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000").cookie(device))
                .andReturn().getResponse().getContentAsString()).get("changes").valueStream().toList();
    }

    private JsonNode lastChange(UUID id) throws Exception {
        JsonNode found = null;
        for (JsonNode c : changes(laptop)) {
            if (c.get("id").asString().equals(id.toString())) {
                found = c;
            }
        }
        assertThat(found).as(id.toString()).isNotNull();
        return found;
    }

    private JsonNode item(UUID id) throws Exception {
        return lastChange(id).get("data");
    }

    private JsonNode devices(Cookie device) throws Exception {
        return read(mvc.perform(get("/api/devices").cookie(device)).andExpect(status().isOk()).andReturn()
                .getResponse().getContentAsString());
    }
}
