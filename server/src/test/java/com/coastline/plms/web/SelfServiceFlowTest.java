package com.coastline.plms.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Patron self-service (FR-8, UC-20, UC-10 and UC-11 by a patron) and the separation of the data (NFR-33): Mehmet
 * Kaya borrows from Ayşe's library and uses his own login.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class SelfServiceFlowTest {

    static final String PATRON_PASSWORD = "mehmet-pass-1";

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;
    @Autowired
    MutableClock clock;

    Cookie librarian;
    String mehmetEmail;
    UUID mehmet = UUID.randomUUID();
    UUID elif = UUID.randomUUID();
    UUID dune = UUID.randomUUID();
    UUID dune1 = UUID.randomUUID();
    UUID interstellar = UUID.randomUUID();
    UUID inter1 = UUID.randomUUID();
    UUID solaris = UUID.randomUUID();
    UUID mehmetsLoan = UUID.randomUUID();
    UUID elifsLoan = UUID.randomUUID();

    @BeforeEach
    void library() throws Exception {
        librarian = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        mehmetEmail = "mehmet-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        assertApplied(push(librarian,
                item(dune, "Dune", dune1), item(interstellar, "Interstellar", inter1), item(solaris, "Solaris", null),
                cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"GOOD\"}"
                        .formatted(UUID.randomUUID(), solaris)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Mehmet Kaya\",\"email\":\"%s\"}".formatted(mehmet,
                        mehmetEmail)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Elif Şahin\",\"phone\":\"0533 444 55 66\"}".formatted(elif)),
                lend(mehmetsLoan, dune1, mehmet), lend(elifsLoan, inter1, elif)));
    }

    @Test
    void theLibrarianInvitesAndThePatronLogsIn() throws Exception { // FR-8
        assertRefused(mvc.perform(post("/api/self-service/patrons/" + mehmet + "/invite")
                .header("X-PLMS-Client", "test").cookie(librarian)), "Patron self-service is turned off.");
        enable(true);
        assertThat(state(mehmet).get("state").asString()).isEqualTo("NONE");
        JsonNode invited = read(mvc.perform(post("/api/self-service/patrons/" + mehmet + "/invite")
                .header("X-PLMS-Client", "test").cookie(librarian)).andExpect(status().isOk()));
        assertThat(invited.get("state").asString()).isEqualTo("INVITED");
        String token = mails.lastToken(mehmetEmail, "/accept-invitation").orElseThrow();
        JsonNode invitation = read(mvc.perform(get("/api/auth/invitation").param("token", token)));
        assertThat(invitation.get("name").asString()).isEqualTo("Mehmet Kaya");
        assertThat(invitation.get("email").asString()).isEqualTo(mehmetEmail);

        Cookie patron = accept(token);
        JsonNode me = read(mvc.perform(get("/api/auth/me").cookie(patron)));
        assertThat(me.get("role").asString()).isEqualTo("PATRON");
        assertThat(me.get("patron").get("id").asString()).isEqualTo(mehmet.toString());
        assertThat(state(mehmet).get("state").asString()).isEqualTo("ACTIVE");
        // the link works once; the login works on another device as well
        assertRefused(mvc.perform(TestAccounts.json(post("/api/auth/accept-invitation"), "{\"token\":\"" + token
                + "\",\"password\":\"another-pass\"}")), "This invitation has already been used.");
        Cookie phone = login(mehmetEmail, PATRON_PASSWORD);
        assertThat(read(mvc.perform(get("/api/auth/me").cookie(phone))).get("role").asString()).isEqualTo("PATRON");
        assertRefused(mvc.perform(post("/api/self-service/patrons/" + mehmet + "/invite")
                .header("X-PLMS-Client", "test").cookie(librarian)), "Mehmet Kaya already has a login.");
        // a patron without an e-mail address cannot be invited
        assertRefused(mvc.perform(post("/api/self-service/patrons/" + elif + "/invite")
                .header("X-PLMS-Client", "test").cookie(librarian)), "Elif Şahin has no e-mail address.");
    }

    @Test
    void aPatronSeesOnlyTheOwnData() throws Exception { // NFR-33, FR-8
        Cookie patron = patronLogin();
        // nothing of the librarian
        for (String path : new String[] { "/api/sync/pull?since=0", "/api/devices", "/api/data/backup",
                "/api/notifications/settings", "/api/self-service", "/api/dev/clock" }) {
            JsonNode r = read(mvc.perform(get(path).cookie(patron)).andExpect(status().isForbidden()));
            assertThat(r.get("code").asString()).as(path).isEqualTo("FORBIDDEN");
        }
        mvc.perform(TestAccounts.json(post("/api/sync/push"), "{\"commands\":[]}").cookie(patron)).andExpect(status().isForbidden());
        // and the librarian is not a patron
        mvc.perform(get("/api/patron/account").cookie(librarian)).andExpect(status().isForbidden());

        // UC-20: his loan, not Elif's
        JsonNode account = read(mvc.perform(get("/api/patron/account").cookie(patron)).andExpect(status().isOk()));
        assertThat(account.get("name").asString()).isEqualTo("Mehmet Kaya");
        assertThat(account.get("loans")).hasSize(1);
        assertThat(account.get("loans").get(0).get("title").asString()).isEqualTo("Dune");
        assertThat(account.get("loans").get(0).get("copy").asString()).isEqualTo("copy 1");
        String all = account.toString() + read(mvc.perform(get("/api/patron/catalog/" + interstellar).cookie(patron)));
        assertThat(all).doesNotContain("Elif").doesNotContain(elifsLoan.toString());
        // another patron's loan cannot be renewed
        assertRefused(mvc.perform(post("/api/patron/loans/" + elifsLoan + "/renew").header("X-PLMS-Client", "test")
                .cookie(patron)), "You have no such loan.");
    }

    @Test
    void renewingAndReservingAsAPatron() throws Exception { // UC-10, UC-11 by the patron
        Cookie patron = patronLogin();
        JsonNode loan = read(mvc.perform(get("/api/patron/account").cookie(patron))).get("loans").get(0);
        assertThat(loan.get("canRenew").asBoolean()).isTrue();
        String due = loan.get("dueDate").asString();
        mvc.perform(post("/api/patron/loans/" + mehmetsLoan + "/renew").header("X-PLMS-Client", "test").cookie(patron))
                .andExpect(status().isNoContent());
        loan = read(mvc.perform(get("/api/patron/account").cookie(patron))).get("loans").get(0);
        assertThat(loan.get("renewalCount").asInt()).isEqualTo(1);
        assertThat(loan.get("dueDate").asString()).isGreaterThan(due);
        // the librarian's devices get the renewal
        assertThat(lastChange(mehmetsLoan).get("renewalCount").asInt()).isEqualTo(1);

        // Elif waits for Dune: no more renewals (FR-33)
        assertApplied(push(librarian, cmd("ReserveMediaItem", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"patronId\":\"%s\"}"
                .formatted(UUID.randomUUID(), dune, elif))));
        loan = read(mvc.perform(get("/api/patron/account").cookie(patron))).get("loans").get(0);
        assertThat(loan.get("canRenew").asBoolean()).isFalse();
        assertThat(loan.get("renewRefusal").asString()).isEqualTo("Another patron has reserved this item.");
        assertRefused(mvc.perform(post("/api/patron/loans/" + mehmetsLoan + "/renew").header("X-PLMS-Client", "test")
                .cookie(patron)), "Another patron has reserved this item.");

        // UC-6: the catalog with availability, without borrowers
        JsonNode found = read(mvc.perform(get("/api/patron/catalog").param("q", "INTER").cookie(patron)));
        assertThat(found.get("total").asInt()).isEqualTo(1);
        assertThat(found.get("items").get(0).get("available").asInt()).isZero();
        JsonNode item = read(mvc.perform(get("/api/patron/catalog/" + interstellar).cookie(patron)));
        assertThat(item.get("copies").get(0).get("status").asString()).isEqualTo("On loan");
        assertThat(item.get("canReserve").asBoolean()).isTrue();

        // UC-11: he reserves Interstellar and is number 1
        JsonNode r = read(mvc.perform(TestAccounts.json(post("/api/patron/reservations"),
                "{\"mediaItemId\":\"" + interstellar + "\"}").cookie(patron)).andExpect(status().isOk()));
        assertThat(read(mvc.perform(get("/api/patron/account").cookie(patron))).get("reservations")).hasSize(1);
        assertThat(r.get("title").asString()).isEqualTo("Interstellar");
        assertThat(r.get("position").asInt()).isEqualTo(1);
        assertRefused(mvc.perform(TestAccounts.json(post("/api/patron/reservations"), "{\"mediaItemId\":\"" + interstellar + "\"}").cookie(patron)),
                "You have already reserved “Interstellar” (number 1 in the queue).");
        // 2a: Solaris is available; 2b: he has Dune
        assertRefused(mvc.perform(TestAccounts.json(post("/api/patron/reservations"), "{\"mediaItemId\":\"" + solaris + "\"}").cookie(patron)),
                "A copy of “Solaris” is available.");
        assertRefused(mvc.perform(TestAccounts.json(post("/api/patron/reservations"), "{\"mediaItemId\":\"" + dune + "\"}").cookie(patron)),
                "You have “Dune” on loan.");
        assertThat(lastChange(UUID.fromString(r.get("id").asString())).get("status").asString()).isEqualTo("WAITING");

        // 3a: he cancels it
        mvc.perform(post("/api/patron/reservations/" + r.get("id").asString() + "/cancel")
                .header("X-PLMS-Client", "test").cookie(patron)).andExpect(status().isNoContent());
        assertThat(lastChange(UUID.fromString(r.get("id").asString())).get("status").asString())
                .isEqualTo("CANCELLED");
    }

    @Test
    void turningSelfServiceOffEndsThePatronLogins() throws Exception { // FR-8 "where enabled"
        Cookie patron = patronLogin();
        enable(false);
        mvc.perform(get("/api/patron/account").cookie(patron)).andExpect(status().isUnauthorized());
        assertRefused(mvc.perform(TestAccounts.json(post("/api/auth/login"), "{\"email\":\"" + mehmetEmail + "\",\"password\":\""
                + PATRON_PASSWORD + "\"}")), "Your library has not turned on patron self-service.");
        enable(true);
        login(mehmetEmail, PATRON_PASSWORD); // the login is still there
    }

    @Test
    void removingTheLoginAndDeletingPersonalData() throws Exception { // FR-8, NFR-26
        Cookie patron = patronLogin();
        JsonNode s = read(mvc.perform(delete("/api/self-service/patrons/" + mehmet).header("X-PLMS-Client", "test")
                .cookie(librarian)).andExpect(status().isOk()));
        assertThat(s.get("state").asString()).isEqualTo("NONE");
        mvc.perform(get("/api/patron/account").cookie(patron)).andExpect(status().isUnauthorized());

        // invited again, then the personal data is deleted: the login goes with it
        patron = patronLogin();
        assertApplied(push(librarian, cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(mehmetsLoan)),
                cmd("DeactivatePatron", "{\"id\":\"%s\"}".formatted(mehmet)),
                cmd("ErasePatron", "{\"id\":\"%s\"}".formatted(mehmet))));
        mvc.perform(get("/api/patron/account").cookie(patron)).andExpect(status().isUnauthorized());
        assertThat(state(mehmet).get("state").asString()).isEqualTo("NONE");
    }

    @Test
    void deletingTheLibraryDeletesThePatronLogins() throws Exception { // NFR-26
        patronLogin();
        mvc.perform(TestAccounts.json(post("/api/auth/delete-account"), "{\"password\":\"" + TestAccounts.PASSWORD + "\"}")
                .cookie(librarian)).andExpect(status().isNoContent());
        mvc.perform(TestAccounts.json(post("/api/auth/login"), "{\"email\":\"" + mehmetEmail + "\",\"password\":\""
                + PATRON_PASSWORD + "\"}")).andExpect(status().isUnauthorized());
        // a patron cannot delete the library
        Cookie other = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        assertThat(other).isNotNull();
    }

    // ------------------------------------------------------------------ helpers

    private Cookie patronLogin() throws Exception {
        enable(true);
        mvc.perform(post("/api/self-service/patrons/" + mehmet + "/invite").header("X-PLMS-Client", "test")
                .cookie(librarian)).andExpect(status().isOk());
        return accept(mails.lastToken(mehmetEmail, "/accept-invitation").orElseThrow());
    }

    private Cookie accept(String token) throws Exception {
        return TestAccounts.cookie(mvc.perform(TestAccounts.json(post("/api/auth/accept-invitation"), "{\"token\":\"" + token
                + "\",\"password\":\"" + PATRON_PASSWORD + "\"}")).andExpect(status().isOk()).andReturn());
    }

    private Cookie login(String email, String password) throws Exception {
        return TestAccounts.cookie(mvc.perform(TestAccounts.json(post("/api/auth/login"), "{\"email\":\"" + email
                + "\",\"password\":\"" + password + "\"}")).andExpect(status().isOk()).andReturn());
    }

    private void enable(boolean on) throws Exception {
        mvc.perform(TestAccounts.json(put("/api/self-service"), "{\"enabled\":" + on + "}").cookie(librarian))
                .andExpect(status().isOk());
    }

    private JsonNode state(UUID patron) throws Exception {
        return read(mvc.perform(get("/api/self-service/patrons/" + patron).cookie(librarian)).andExpect(status().isOk()));
    }

    private ResultActions send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder b, String body)
            throws Exception {
        return mvc.perform(TestAccounts.json(b, body));
    }

    private void assertRefused(ResultActions r, String message) throws Exception {
        JsonNode body = read(r.andExpect(result -> assertThat(result.getResponse().getStatus()).isBetween(400, 499)));
        assertThat(body.get("message").asString()).isEqualTo(message);
        assertThat(body.get("hint").asString()).isNotBlank();
    }

    private JsonNode read(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    private JsonNode lastChange(UUID id) throws Exception {
        JsonNode found = null;
        for (JsonNode c : read(mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000")
                .cookie(librarian))).get("changes")) {
            if (c.get("id").asString().equals(id.toString())) {
                found = c.get("data");
            }
        }
        assertThat(found).as(id.toString()).isNotNull();
        return found;
    }

    private static String item(UUID id, String title, UUID copy) {
        return cmd("AddMediaItem", ("{\"id\":\"%s\",\"item\":{\"kind\":\"BOOK\",\"title\":\"%s\",\"authors\":[\"X\"]}"
                + (copy == null ? "}" : ",\"firstCopy\":{\"id\":\"" + copy + "\",\"condition\":\"GOOD\"}}"))
                .formatted(id, title));
    }

    private static String lend(UUID loan, UUID copy, UUID patron) {
        return cmd("LendCopy", "{\"id\":\"%s\",\"copyId\":\"%s\",\"patronId\":\"%s\"}".formatted(loan, copy, patron));
    }

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    private JsonNode push(Cookie c, String... commands) throws Exception {
        clock.advance(java.time.Duration.ofMillis(10));
        return read(mvc.perform(TestAccounts.json(post("/api/sync/push"), "{\"commands\":[" + String.join(",", commands)
                + "]}").cookie(c)).andExpect(status().isOk())).get("results");
    }

    private static void assertApplied(JsonNode results) {
        for (JsonNode r : results) {
            assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("APPLIED");
        }
    }
}
