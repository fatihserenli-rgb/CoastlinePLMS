package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.support.TestAccounts;
import com.coastline.plms.support.TestSupportConfiguration;
import com.coastline.plms.support.TestSupportConfiguration.MutableClock;
import com.coastline.plms.support.TestSupportConfiguration.RecordingMailGateway;
import com.coastline.plms.support.TestSupportConfiguration.RecordingPushGateway;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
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
 * UC-16 Monitor Loans and Holds (FR-39, FR-47, FR-49 – FR-54, NFR-16): the checks issue due-soon, overdue,
 * reservation-ready, hold-expired and low-stock notifications once; they reach the devices (Web Push) and – when
 * turned on – the patrons by e-mail. Scenario lateReturnWithFine with the developer clock.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class NotificationFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    RecordingPushGateway pushes;
    @Autowired
    ObjectMapper json;
    @Autowired
    MutableClock clock;
    @Autowired
    com.coastline.plms.infrastructure.persistence.LibraryRepository libraries;
    @Autowired
    com.coastline.plms.application.sync.SyncControl sync;
    @Autowired
    org.springframework.jdbc.core.simple.JdbcClient jdbc;

    Cookie device;
    UUID dune;
    UUID dune1;
    UUID dune2;
    UUID mehmet;
    UUID elif;
    UUID zeynep;
    String mehmetsMail;

    @BeforeEach
    void library() throws Exception {
        device = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        setDate("2026-11-01");
        dune = UUID.randomUUID();
        dune1 = UUID.randomUUID();
        dune2 = UUID.randomUUID();
        mehmet = UUID.randomUUID();
        elif = UUID.randomUUID();
        zeynep = UUID.randomUUID();
        mehmetsMail = "mehmet-" + mehmet + "@example.com";
        assertApplied(push(cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"Dune","authors":["Frank Herbert"],"lowStockThreshold":1},
                 "firstCopy":{"id":"%s","condition":"GOOD"}}""".formatted(dune, dune1))));
        assertApplied(push(cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"GOOD\"}".formatted(dune2, dune)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Mehmet Kaya\",\"email\":\"%s\"}".formatted(mehmet, mehmetsMail)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Elif Şahin\",\"phone\":\"0533 444 55 66\"}".formatted(elif)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Zeynep Ak\",\"email\":\"zeynep-%s@example.com\"}"
                        .formatted(zeynep, zeynep))));
    }

    @AfterEach
    void mailServerBack() {
        mails.failWith(null);
    }

    @Test
    void scenarioLateReturnWithFine() throws Exception { // steps 1, 2 and 4; FR-50 – FR-52
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet)));
        setDate("2026-11-12");
        assertThat(notifications()).isEmpty();

        // step 1: on 13 November the check shows that Mehmet's loan of Dune is due in two days
        setDate("2026-11-13");
        List<JsonNode> list = notifications();
        assertThat(list).hasSize(1);
        JsonNode dueSoon = list.get(0);
        assertThat(dueSoon.get("type").asString()).isEqualTo("DUE_SOON");
        assertThat(dueSoon.get("message").asString()).isEqualTo("Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).");
        assertThat(dueSoon.get("read").asBoolean()).isFalse();
        assertThat(dueSoon.get("link").asString()).isEqualTo("/patrons/" + mehmet);
        assertThat(dueSoon.get("createdOn").asString()).startsWith("2026-11-13");
        // decision 9: once per due date – not again on the next days
        setDate("2026-11-14");
        setDate("2026-11-15");
        assertThat(notifications()).hasSize(1);

        // step 2: on 16 November an overdue notification, then one a day (FR-51)
        setDate("2026-11-16");
        assertThat(messages()).contains("Dune (copy 1) lent to Mehmet Kaya is 1 day overdue (due 15.11.2026).");
        check(0); // the same day: nothing new
        setDate("2026-11-17");
        assertThat(messages()).contains("Dune (copy 1) lent to Mehmet Kaya is 2 days overdue (due 15.11.2026).");
        assertThat(notifications()).hasSize(3);

        // step 4: Zeynep waits; the return on 19 November makes her reservation ready
        UUID reservation = UUID.randomUUID();
        assertApplied(push(lend(UUID.randomUUID(), dune2, elif)));
        assertApplied(push(cmd("ReserveMediaItem", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"patronId\":\"%s\"}"
                .formatted(reservation, dune, zeynep))));
        setDate("2026-11-19");
        assertApplied(push(cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(loan))));
        JsonNode ready = byType("RESERVATION_READY").get(0);
        assertThat(ready.get("message").asString()).isEqualTo("Dune (copy 1) is held for Zeynep Ak until 22.11.2026.");
        assertThat(ready.get("link").asString()).isEqualTo("/catalog/" + dune);
        assertThat(ready.get("reservationId").asString()).isEqualTo(reservation.toString());

        // FR-39, FR-52: the hold is not picked up
        setDate("2026-11-23");
        JsonNode expired = byType("HOLD_EXPIRED").get(0);
        assertThat(expired.get("message").asString())
                .isEqualTo("The hold of Dune for Zeynep Ak expired on 23.11.2026; the copy is available again.");
    }

    @Test
    void notificationsAreMarkedAsReadOnEveryDevice() throws Exception { // FR-53
        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet)));
        setDate("2026-11-16");
        List<JsonNode> list = notifications();
        assertThat(list).hasSize(1); // overdue (the due date has passed: no due-soon notification any more)
        List<String> ids = list.stream().map(n -> "\"" + n.get("id").asString() + "\"").toList();
        assertApplied(push(cmd("MarkNotificationsRead", "{\"ids\":[" + String.join(",", ids) + "]}")));
        assertThat(notifications()).allSatisfy(n -> assertThat(n.get("read").asBoolean()).isTrue());
    }

    @Test
    void lowStock() throws Exception { // FR-47, UC-7 6a
        // threshold 1: lending copy 1 leaves 1 available – not below; lending copy 2 leaves 0
        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet)));
        assertThat(byType("LOW_STOCK")).isEmpty();
        assertApplied(push(lend(UUID.randomUUID(), dune2, elif)));
        assertThat(byType("LOW_STOCK")).hasSize(1);
        assertThat(byType("LOW_STOCK").get(0).get("message").asString())
                .isEqualTo("Low stock: “Dune” has 0 available copies (threshold 1).");
    }

    @Test
    void devicesGetTheNotifications() throws Exception { // FR-53, Web Push
        JsonNode settings = getJson("/api/notifications/settings");
        assertThat(settings.get("pushPublicKey").asString()).isEqualTo("BTestPublicKey");
        assertThat(settings.get("pushOnThisDevice").asBoolean()).isFalse();

        String endpoint = "https://push.example.com/" + UUID.randomUUID();
        mvc.perform(json(post("/api/notifications/push-subscription"),
                "{\"endpoint\":\"%s\",\"keys\":{\"p256dh\":\"BKey\",\"auth\":\"secret\"}}".formatted(endpoint))
                .cookie(device)).andExpect(status().isNoContent());
        assertThat(getJson("/api/notifications/settings").get("pushOnThisDevice").asBoolean()).isTrue();

        // the test notification of the settings
        mvc.perform(json(post("/api/notifications/push-test"), "{}").cookie(device)).andExpect(status().isNoContent());
        assertThat(pushes.to(endpoint)).hasSize(1);

        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet)));
        setDate("2026-11-13");
        notifications();
        var sent = pushes.to(endpoint);
        assertThat(sent).hasSize(2);
        assertThat(sent.get(1).message().title()).isEqualTo("Due soon");
        assertThat(sent.get(1).message().body()).isEqualTo("Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).");
        assertThat(sent.get(1).message().url()).isEqualTo("/patrons/" + mehmet);

        // the browser withdrew the permission: the subscription is forgotten
        pushes.gone.add(endpoint);
        setDate("2026-11-16");
        notifications();
        assertThat(getJson("/api/notifications/settings").get("pushOnThisDevice").asBoolean()).isFalse();
    }

    @Test
    void afterTheLogoutTheDeviceGetsNoMore() throws Exception { // FR-53, FR-72
        String endpoint = "https://push.example.com/" + UUID.randomUUID();
        mvc.perform(json(post("/api/notifications/push-subscription"),
                "{\"endpoint\":\"%s\",\"keys\":{\"p256dh\":\"BKey\",\"auth\":\"secret\"}}".formatted(endpoint))
                .cookie(device)).andExpect(status().isNoContent());
        Cookie other = TestAccounts.login(mvc, emailOf(device));
        mvc.perform(json(post("/api/auth/logout"), "{}").cookie(device)).andExpect(status().is2xxSuccessful());
        device = other;
        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet)));
        setDate("2026-11-13");
        assertThat(notifications()).hasSize(1);
        assertThat(pushes.to(endpoint)).isEmpty();

        // turned off on a device
        String second = "https://push.example.com/" + UUID.randomUUID();
        mvc.perform(json(post("/api/notifications/push-subscription"),
                "{\"endpoint\":\"%s\",\"keys\":{\"p256dh\":\"BKey\",\"auth\":\"secret\"}}".formatted(second))
                .cookie(device)).andExpect(status().isNoContent());
        mvc.perform(json(delete("/api/notifications/push-subscription"), "{\"endpoint\":\"%s\"}".formatted(second))
                .cookie(device)).andExpect(status().isNoContent());
        assertThat(getJson("/api/notifications/settings").get("pushOnThisDevice").asBoolean()).isFalse();
    }

    @Test
    void remindersAreEmailedToThePatrons() throws Exception { // FR-54, UC-16 step 5 and 5a
        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet), lend(UUID.randomUUID(), dune2, elif)));
        // turned off (the default): no e-mail
        setDate("2026-11-13");
        assertThat(mails.to(mehmetsMail)).isEmpty();
        assertThat(byType("DUE_SOON")).allSatisfy(n -> assertThat(n.get("emailStatus").isNull()).isTrue());

        JsonNode settings = json.readTree(mvc.perform(json(put("/api/notifications/settings"), "{\"emailReminders\":true}")
                .cookie(device)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(settings.get("emailReminders").asBoolean()).isTrue();

        setDate("2026-11-16");
        var sent = mails.to(mehmetsMail);
        assertThat(sent).hasSize(1);
        assertThat(sent.get(0).subject()).isEqualTo("“Dune” is overdue");
        assertThat(sent.get(0).text()).contains("Hello Mehmet Kaya").contains("was due on 15.11.2026");
        JsonNode mehmets = byType("OVERDUE").stream().filter(n -> n.get("patronId").asString().equals(mehmet.toString()))
                .findFirst().orElseThrow();
        assertThat(mehmets.get("emailStatus").asString()).isEqualTo("SENT");
        assertThat(mehmets.get("emailTo").asString()).isEqualTo(mehmetsMail);
        // Elif has no e-mail address
        JsonNode elifs = byType("OVERDUE").stream().filter(n -> n.get("patronId").asString().equals(elif.toString()))
                .findFirst().orElseThrow();
        assertThat(elifs.get("emailStatus").asString()).isEqualTo("NO_ADDRESS");

        // UC-16 5a: the mail server cannot be reached – the notification is there, the failure is recorded
        mails.failWith("Connection refused");
        setDate("2026-11-17");
        JsonNode failed = byType("OVERDUE").stream()
                .filter(n -> n.get("patronId").asString().equals(mehmet.toString()) && n.get("message").asString().contains("2 days"))
                .findFirst().orElseThrow();
        assertThat(failed.get("emailStatus").asString()).isEqualTo("FAILED");
        assertThat(failed.get("emailError").asString()).isEqualTo("Connection refused");
    }

    @Test
    void theChecksRunOnRequest() throws Exception { // "Run checks now"
        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet)));
        setDate("2026-11-09"); // due in 6 days: nothing yet
        assertThat(notifications()).isEmpty();
        // a longer reminder period: the next check (here: on request) finds the loan
        assertApplied(push(cmd("UpdatePolicy", "{\"changes\":{\"reminderDays\":6}}")));
        check(1);
        check(0);
        assertThat(messages()).containsExactly("Dune (copy 1) lent to Mehmet Kaya is due in 6 days (15.11.2026).");
    }

    @Test
    void theHourlyCheckRunsWithoutAnyDevice() throws Exception { // FR-49, UC-16 step 1
        setDate("2026-11-11");
        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet))); // due 25.11.
        // twelve days pass, no device synchronises
        clock.advance(java.time.Duration.ofDays(12));
        new com.coastline.plms.infrastructure.config.NotificationConfig.HourlyChecks(libraries, sync).run();
        assertThat(notificationRows()).containsExactly(
                "DUE_SOON: Dune (copy 1) lent to Mehmet Kaya is due in 2 days (25.11.2026).");
    }

    // ------------------------------------------------------------------ helpers

    private void check(int expected) throws Exception {
        JsonNode result = json.readTree(mvc.perform(json(post("/api/notifications/check"), "{}").cookie(device))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(result.get("issued").asLong()).isEqualTo(expected);
    }

    private static String lend(UUID loan, UUID copy, UUID patron) {
        return cmd("LendCopy", "{\"id\":\"%s\",\"copyId\":\"%s\",\"patronId\":\"%s\"}".formatted(loan, copy, patron));
    }

    private void setDate(String date) throws Exception {
        mvc.perform(json(post("/api/dev/clock"), "{\"date\":\"" + date + "\"}").cookie(device)).andExpect(status().isOk());
    }

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    private JsonNode push(String... commands) throws Exception {
        clock.advance(java.time.Duration.ofMillis(10));
        String res = mvc.perform(json(post("/api/sync/push"), "{\"commands\":[" + String.join(",", commands) + "]}")
                .cookie(device)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(res).get("results");
    }

    private static void assertApplied(JsonNode results) {
        for (JsonNode r : results) {
            assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("APPLIED");
        }
    }

    private JsonNode getJson(String path) throws Exception {
        return json.readTree(mvc.perform(get(path).cookie(device)).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString());
    }

    /** The newest version of every notification; the download runs the checks first (as on every device). */
    private List<JsonNode> notifications() throws Exception {
        JsonNode changes = getJson("/api/sync/pull?since=0&limit=1000").get("changes");
        Map<String, JsonNode> rows = new LinkedHashMap<>();
        for (JsonNode c : changes) {
            if (c.get("type").asString().equals("notification")) {
                rows.put(c.get("id").asString(), c.get("data"));
            }
        }
        return new ArrayList<>(rows.values());
    }

    /** The notifications in the database, without a download (which would run the checks). */
    private List<String> notificationRows() {
        UUID lib = jdbc.sql("SELECT library_id FROM patron WHERE id = :id").param("id", mehmet).query(UUID.class).single();
        return jdbc.sql("SELECT type || ': ' || message FROM notification WHERE library_id = :lib ORDER BY version")
                .param("lib", lib).query(String.class).list();
    }

    private List<String> messages() throws Exception {
        return notifications().stream().map(n -> n.get("message").asString()).toList();
    }

    private List<JsonNode> byType(String type) throws Exception {
        return notifications().stream().filter(n -> n.get("type").asString().equals(type)).toList();
    }

    private String emailOf(Cookie session) throws Exception {
        return json.readTree(mvc.perform(get("/api/auth/me").cookie(session)).andReturn().getResponse()
                .getContentAsString()).get("user").get("email").asString();
    }
}
