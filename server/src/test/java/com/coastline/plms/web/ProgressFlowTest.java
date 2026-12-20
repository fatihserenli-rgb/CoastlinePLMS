package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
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
 * UC-15 Track Progress (FR-59 – FR-63, FR-75, FR-76) and the reading reminder of UC-16 3a (FR-74); scenarios
 * trackReadingProgress and logReadingOnTheTrain of the RAD.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class ProgressFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;
    @Autowired
    MutableClock clock;

    Cookie device;
    UUID wind = UUID.randomUUID();
    UUID interstellar = UUID.randomUUID();

    @BeforeEach
    void catalog() throws Exception {
        device = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        assertApplied(push(cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"The Name of the Wind","authors":["Patrick Rothfuss"],
                 "pageCount":662}}""".formatted(wind)), cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"DVD","title":"Interstellar","director":"Christopher Nolan"}}"""
                .formatted(interstellar))));
    }

    @Test
    void scenarioTrackReadingProgress() throws Exception { // UC-15, FR-59, FR-61 – FR-63, FR-75, FR-76
        setDate("2026-11-04");
        assertApplied(push(session(wind, 367, null, "Chapters 1–40", null)));
        JsonNode p = progress(wind);
        assertThat(p.get("status").asString()).isEqualTo("IN_PROGRESS");
        assertThat(p.get("currentPosition").asInt()).isEqualTo(367);
        assertThat(p.get("startedOn").asString()).isEqualTo("2026-11-04");
        assertThat(messages("MILESTONE")).containsExactly("You passed 50 % of “The Name of the Wind” (367 of 662 pages).");

        // 1.–2. after an evening of reading she logs 45 pages: 412 of 662 pages (62 %), 250 remaining
        setDate("2026-11-11");
        assertApplied(push(session(wind, 45, null, null, null)));
        assertThat(progress(wind).get("currentPosition").asInt()).isEqualTo(412);
        assertThat(messages("MILESTONE")).hasSize(1); // no milestone between 55 % and 62 %

        // logReadingOnTheTrain: 85 pages in 95 minutes → 497 of 662 pages (75 %), a milestone notification
        assertApplied(push(session(wind, 85, null, null, 95)));
        assertThat(progress(wind).get("currentPosition").asInt()).isEqualTo(497);
        JsonNode milestone = byType("MILESTONE").get(1);
        assertThat(milestone.get("message").asString())
                .isEqualTo("You passed 75 % of “The Name of the Wind” (497 of 662 pages).");
        assertThat(milestone.get("link").asString()).isEqualTo("/catalog/" + wind);

        // 3. a week later she finishes the book – more pages than were left (FR-62): Completed, then 5 stars
        setDate("2026-11-18");
        assertApplied(push(session(wind, 200, null, null, 150)));
        p = progress(wind);
        assertThat(p.get("status").asString()).isEqualTo("COMPLETED");
        assertThat(p.get("currentPosition").asInt()).isEqualTo(662);
        assertThat(p.get("completedOn").asString()).isEqualTo("2026-11-18");
        assertThat(messages("MILESTONE")).last()
                .isEqualTo("You finished reading “The Name of the Wind”. Rate it on its page.");
        assertApplied(push(cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"personalRating\":5}}".formatted(wind)),
                cmd("ReviewItem", "{\"id\":\"%s\",\"review\":\"  A wonderful book. \"}".formatted(wind))));
        assertThat(progress(wind).get("review").asString()).isEqualTo("A wonderful book.");
        assertThat(lastChange(wind, "mediaItem").get("personalRating").asInt()).isEqualTo(5);

        // FR-76: the history with date, amount (as counted) and duration
        List<String> history = progress(wind).get("sessions").valueStream()
                .map(s -> s.get("date").asString() + " " + s.get("amount").asInt() + " → " + s.get("positionAfter")
                        .asInt() + " " + (s.get("durationMinutes").isNull() ? "-" : s.get("durationMinutes").asInt()))
                .toList();
        assertThat(history).containsExactly("2026-11-04 367 → 367 -", "2026-11-11 45 → 412 -",
                "2026-11-11 85 → 497 95", "2026-11-18 165 → 662 150");
        assertThat(progress(wind).get("sessions").get(0).get("sections").asString()).isEqualTo("Chapters 1–40");
    }

    @Test
    void restartingAndCorrecting() throws Exception { // UC-15 4a, FR-63
        UUID first = UUID.randomUUID();
        assertApplied(push(session(first, wind, 600, null, null, null), session(wind, 62, null, null, null)));
        assertThat(progress(wind).get("status").asString()).isEqualTo("COMPLETED");
        assertRejected(push(session(wind, 10, null, null, null)), "This item is completed.");
        // deleting an unknown session changes nothing; an item that was never started cannot be restarted
        assertApplied(push(cmd("DeleteSession", "{\"id\":\"%s\",\"sessionId\":\"%s\"}".formatted(wind,
                UUID.randomUUID()))));
        assertRejected(push(cmd("RestartProgress", "{\"id\":\"%s\"}".formatted(interstellar))),
                "Only a completed item can be restarted.");

        // 4a: she reads it again – InProgress from the beginning; the milestones come again
        assertApplied(push(cmd("RestartProgress", "{\"id\":\"%s\"}".formatted(wind))));
        JsonNode p = progress(wind);
        assertThat(p.get("status").asString()).isEqualTo("IN_PROGRESS");
        assertThat(p.get("round").asInt()).isEqualTo(2);
        assertThat(p.get("currentPosition").asInt()).isZero();
        UUID again = UUID.randomUUID();
        assertApplied(push(session(again, wind, 200, null, null, null)));
        assertThat(messages("MILESTONE")).containsExactly("You passed 75 % of “The Name of the Wind” (600 of 662 pages).",
                "You finished reading “The Name of the Wind”. Rate it on its page.",
                "You passed 25 % of “The Name of the Wind” (200 of 662 pages).");

        // a mistyped session is deleted: the position goes back; a session of the first reading only leaves history
        assertApplied(push(cmd("DeleteSession", "{\"id\":\"%s\",\"sessionId\":\"%s\"}".formatted(wind, again))));
        assertThat(progress(wind).get("currentPosition").asInt()).isZero();
        assertApplied(push(cmd("DeleteSession", "{\"id\":\"%s\",\"sessionId\":\"%s\"}".formatted(wind, first))));
        p = progress(wind);
        assertThat(p.get("sessions")).hasSize(1);
        assertThat(p.get("status").asString()).isEqualTo("IN_PROGRESS");
        // a restart from a second device (nothing read yet in this round) changes nothing; later it is refused
        assertApplied(push(cmd("RestartProgress", "{\"id\":\"%s\"}".formatted(wind))));
        assertThat(progress(wind).get("round").asInt()).isEqualTo(2);
        assertApplied(push(session(wind, 10, null, null, null)));
        assertRejected(push(cmd("RestartProgress", "{\"id\":\"%s\"}".formatted(wind))),
                "Only a completed item can be restarted.");
    }

    @Test
    void deletingTheCompletingSessionReopensTheItem() throws Exception { // FR-63
        UUID last = UUID.randomUUID();
        assertApplied(push(session(wind, 600, null, null, null), session(last, wind, 62, null, null, null)));
        assertApplied(push(cmd("DeleteSession", "{\"id\":\"%s\",\"sessionId\":\"%s\"}".formatted(wind, last))));
        JsonNode p = progress(wind);
        assertThat(p.get("status").asString()).isEqualTo("IN_PROGRESS");
        assertThat(p.get("currentPosition").asInt()).isEqualTo(600);
        assertThat(p.get("completedOn").isNull()).isTrue();
    }

    @Test
    void minutesOfADvdAndTheChecks() throws Exception { // FR-60, FR-62
        // no runtime yet: the librarian enters it first (the device sends both changes)
        assertRejected(push(session(interstellar, 95, null, null, null)), "The DVD has no runtime.");
        assertApplied(push(cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"runtimeMinutes\":169}}"
                .formatted(interstellar))));
        setDate("2026-11-11");
        assertRejected(push(session(interstellar, 30, "2026-11-12", null, null)),
                "The date of a session cannot be in the future.");
        UUID id = UUID.randomUUID();
        String cmd = session(id, interstellar, 95, "2026-11-10", "Scenes 1–12", null);
        assertApplied(push(cmd));
        assertApplied(push(session(id, interstellar, 95, "2026-11-10", "Scenes 1–12", null))); // sent twice
        JsonNode p = progress(interstellar);
        assertThat(p.get("currentPosition").asInt()).isEqualTo(95);
        assertThat(p.get("sessions")).hasSize(1);
        assertThat(p.get("lastSessionOn").asString()).isEqualTo("2026-11-10");
        assertThat(messages("MILESTONE")).containsExactly("You passed 50 % of “Interstellar” (95 of 169 minutes).");
    }

    @Test
    void readingReminders() throws Exception { // FR-74, UC-16 3a; reading reminder interval 7 days (policy)
        setDate("2026-11-01");
        assertApplied(push(session(wind, 100, null, null, null)));
        setDate("2026-11-07");
        assertThat(byType("READING_REMINDER")).isEmpty();
        setDate("2026-11-08");
        JsonNode reminder = byType("READING_REMINDER").get(0);
        assertThat(reminder.get("message").asString()).isEqualTo(
                "You have not logged a reading session for “The Name of the Wind” since 01.11.2026 (100 of 662 pages, 15 %).");
        assertThat(reminder.get("link").asString()).isEqualTo("/catalog/" + wind);
        setDate("2026-11-09");
        assertThat(byType("READING_REMINDER")).hasSize(1); // once per pause

        // a new session starts the count again
        assertApplied(push(session(wind, 20, null, null, null)));
        setDate("2026-11-16");
        assertThat(messages("READING_REMINDER")).last().isEqualTo(
                "You have not logged a reading session for “The Name of the Wind” since 09.11.2026 (120 of 662 pages, 18 %).");

        // where reading reminders are enabled: she turns them off
        JsonNode settings = json.readTree(mvc.perform(json(put("/api/notifications/settings"),
                "{\"readingReminders\":false}").cookie(device)).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsString());
        assertThat(settings.get("readingReminders").asBoolean()).isFalse();
        assertThat(settings.get("emailReminders").asBoolean()).isFalse();
        assertApplied(push(session(wind, 20, null, null, null)));
        setDate("2026-11-30");
        assertThat(byType("READING_REMINDER")).hasSize(2);
    }

    @Test
    void completedItemsGetNoReadingReminder() throws Exception { // FR-74: only InProgress items
        setDate("2026-11-01");
        assertApplied(push(session(wind, 662, null, null, null)));
        setDate("2026-11-20");
        assertThat(byType("READING_REMINDER")).isEmpty();
        assertThat(json.readTree(mvc.perform(get("/api/notifications/settings").cookie(device)).andReturn()
                .getResponse().getContentAsString()).get("readingReminders").asBoolean()).isTrue();
    }

    // ------------------------------------------------------------------ helpers

    private static String session(UUID item, int amount, String date, String sections, Integer duration) {
        return session(UUID.randomUUID(), item, amount, date, sections, duration);
    }

    private static String session(UUID sessionId, UUID item, int amount, String date, String sections,
            Integer duration) {
        return cmd("LogSession", "{\"id\":\"%s\",\"sessionId\":\"%s\",\"amount\":%d,\"date\":%s,\"sections\":%s,\"durationMinutes\":%s}"
                .formatted(item, sessionId, amount, date == null ? "null" : "\"" + date + "\"",
                        sections == null ? "null" : "\"" + sections + "\"", duration));
    }

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    private void setDate(String date) throws Exception {
        mvc.perform(json(post("/api/dev/clock"), "{\"date\":\"" + date + "\"}").cookie(device)).andExpect(status().isOk());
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

    private static void assertRejected(JsonNode results, String message) {
        JsonNode r = results.get(0);
        assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("REJECTED");
        assertThat(r.get("message").asString()).isEqualTo(message);
        assertThat(r.get("hint").asString()).isNotBlank();
    }

    private List<JsonNode> changes() throws Exception {
        return json.readTree(mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000")
                .cookie(device)).andReturn().getResponse().getContentAsString()).get("changes").valueStream().toList();
    }

    private JsonNode lastChange(UUID id, String type) throws Exception {
        JsonNode found = null;
        for (JsonNode c : changes()) {
            if (c.get("id").asString().equals(id.toString()) && c.get("type").asString().equals(type)) {
                found = c;
            }
        }
        assertThat(found).as(type + " " + id).isNotNull();
        return found.get("data");
    }

    private JsonNode progress(UUID item) throws Exception {
        return lastChange(item, "progress");
    }

    private List<JsonNode> byType(String type) throws Exception {
        Map<String, JsonNode> rows = new LinkedHashMap<>();
        for (JsonNode c : changes()) {
            if (c.get("type").asString().equals("notification")) {
                rows.put(c.get("id").asString(), c.get("data"));
            }
        }
        return new ArrayList<>(rows.values()).stream().filter(n -> n.get("type").asString().equals(type)).toList();
    }

    private List<String> messages(String type) throws Exception {
        return byType(type).stream().map(n -> n.get("message").asString()).toList();
    }
}
