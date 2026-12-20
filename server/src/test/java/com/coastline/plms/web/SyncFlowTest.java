package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.support.TestAccounts;
import com.coastline.plms.support.TestSupportConfiguration;
import com.coastline.plms.support.TestSupportConfiguration.RecordingMailGateway;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * UC-23 Synchronize Library Data with the catalog commands (FR-9 – FR-12, FR-15, FR-66, FR-78, FR-80) against a
 * real PostgreSQL database.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class SyncFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;

    String email;
    Cookie laptop;

    @BeforeEach
    void newAccount() throws Exception {
        email = TestAccounts.newEmail();
        laptop = TestAccounts.newLibrarian(mvc, mails, email);
    }

    // ------------------------------------------------------------------ commands

    static String addDune(UUID itemId, UUID copyId) {
        return command(UUID.randomUUID(), "AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"Dune","authors":["Frank Herbert"],
                 "isbn":"978-0441013593","publisher":"Ace","year":2005,"pageCount":896,"tags":["sci-fi"]},
                 "firstCopy":{"id":"%s","shelfLocation":"A3","condition":"GOOD","acquisitionDate":"2026-10-30"}}
                """.formatted(itemId, copyId));
    }

    static String command(UUID id, String type, String payload) {
        return "{\"id\":\"" + id + "\",\"type\":\"" + type + "\",\"payload\":" + payload
                + ",\"createdAt\":\"2026-11-01T09:00:00Z\"}";
    }

    JsonNode push(Cookie device, String... commands) throws Exception {
        String body = "{\"commands\":[" + String.join(",", commands) + "]}";
        String res = mvc.perform(json(post("/api/sync/push"), body).cookie(device))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(res).get("results");
    }

    JsonNode pull(Cookie device, long since) throws Exception {
        String res = mvc.perform(get("/api/sync/pull").param("since", String.valueOf(since)).cookie(device))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(res);
    }

    // ------------------------------------------------------------------ tests

    @Test
    void anItemAddedOnOneDeviceReachesTheOtherDevice() throws Exception { // FR-66, FR-78, UC-3
        Cookie phone = TestAccounts.login(mvc, email);
        UUID item = UUID.randomUUID();
        UUID copy = UUID.randomUUID();

        JsonNode results = push(laptop, addDune(item, copy));
        assertThat(results.get(0).get("status").asString()).isEqualTo("APPLIED");

        JsonNode pulled = pull(phone, 0);
        assertThat(pulled.get("hasMore").asBoolean()).isFalse();
        JsonNode changes = catalog(pulled);
        assertThat(changes).hasSize(2);
        JsonNode dune = changes.get(0);
        assertThat(dune.get("type").asString()).isEqualTo("mediaItem");
        assertThat(dune.get("data").get("title").asString()).isEqualTo("Dune");
        assertThat(dune.get("data").get("isbn").asString()).isEqualTo("9780441013593");
        JsonNode firstCopy = changes.get(1);
        assertThat(firstCopy.get("type").asString()).isEqualTo("copy");
        assertThat(firstCopy.get("data").get("status").asString()).isEqualTo("AVAILABLE"); // FR-12
        assertThat(firstCopy.get("data").get("shelfLocation").asString()).isEqualTo("A3");

        // nothing new after the latest version
        long latest = pulled.get("latestVersion").asLong();
        assertThat(pull(phone, latest).get("changes")).isEmpty();
    }

    @Test
    void aCommandSentTwiceIsAppliedOnce() throws Exception { // the answer may have been lost on the way
        UUID item = UUID.randomUUID();
        String cmd = addDune(item, UUID.randomUUID());
        push(laptop, cmd);
        long after = pull(laptop, 0).get("latestVersion").asLong();
        JsonNode again = push(laptop, cmd);
        assertThat(again.get(0).get("status").asString()).isEqualTo("APPLIED");
        assertThat(pull(laptop, after).get("changes")).isEmpty();
    }

    @Test
    void commandsAreAppliedInTheOrderInWhichTheyWereMade() throws Exception { // FR-80
        UUID item = UUID.randomUUID();
        JsonNode results = push(laptop,
                addDune(item, UUID.randomUUID()),
                command(UUID.randomUUID(), "UpdateMediaItem",
                        "{\"id\":\"" + item + "\",\"changes\":{\"title\":\"Dune (40th anniversary)\"}}"),
                command(UUID.randomUUID(), "AddCopy", "{\"id\":\"" + UUID.randomUUID() + "\",\"mediaItemId\":\""
                        + item + "\",\"shelfLocation\":\"A3\",\"condition\":\"WORN\"}"));
        for (JsonNode r : results) {
            assertThat(r.get("status").asString()).isEqualTo("APPLIED");
        }
        JsonNode changes = catalog(pull(laptop, 0));
        List<String> types = new ArrayList<>();
        changes.forEach(c -> types.add(c.get("type").asString()));
        assertThat(types).containsExactly("copy", "mediaItem", "copy"); // first copy, renamed item, second copy
        assertThat(changes.get(1).get("data").get("title").asString()).isEqualTo("Dune (40th anniversary)");
    }

    @Test
    void anUpdateChangesOnlyTheFieldsThatWereChanged() throws Exception { // FR-15
        UUID item = UUID.randomUUID();
        push(laptop, addDune(item, UUID.randomUUID()));
        Cookie phone = TestAccounts.login(mvc, email);
        // two devices change different fields
        push(laptop, command(UUID.randomUUID(), "UpdateMediaItem",
                "{\"id\":\"" + item + "\",\"changes\":{\"genre\":\"Science fiction\"}}"));
        push(phone, command(UUID.randomUUID(), "UpdateMediaItem",
                "{\"id\":\"" + item + "\",\"changes\":{\"notes\":\"Signed copy\"}}"));
        JsonNode data = lastItem(pull(laptop, 0));
        assertThat(data.get("genre").asString()).isEqualTo("Science fiction");
        assertThat(data.get("notes").asString()).isEqualTo("Signed copy");
        assertThat(data.get("title").asString()).isEqualTo("Dune");
    }

    @Test
    void invalidChangesAreRejectedWithCauseAndNextStep() throws Exception { // NFR-2, NFR-17
        UUID item = UUID.randomUUID();
        JsonNode results = push(laptop,
                command(UUID.randomUUID(), "AddMediaItem",
                        "{\"id\":\"" + item + "\",\"item\":{\"kind\":\"BOOK\",\"title\":\"No author\"}}"),
                command(UUID.randomUUID(), "AddCopy", "{\"id\":\"" + UUID.randomUUID() + "\",\"mediaItemId\":\""
                        + item + "\",\"condition\":\"GOOD\"}"),
                command(UUID.randomUUID(), "MakeCoffee", "{}"));
        assertThat(results.get(0).get("status").asString()).isEqualTo("REJECTED");
        assertThat(results.get(0).get("message").asString()).contains("at least one author");
        assertThat(results.get(0).get("hint").asString()).isNotBlank();
        assertThat(results.get(1).get("code").asString()).isEqualTo("NOT_FOUND"); // its item was not created
        assertThat(results.get(2).get("message").asString()).contains("Unknown change");
        assertThat(catalog(pull(laptop, 0))).isEmpty(); // nothing partially saved (NFR-5)
    }

    @Test
    void aLibraryIsInvisibleToOtherAccounts() throws Exception { // NFR-33
        UUID item = UUID.randomUUID();
        push(laptop, addDune(item, UUID.randomUUID()));

        Cookie other = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        assertThat(catalog(pull(other, 0))).isEmpty();
        JsonNode r = push(other, command(UUID.randomUUID(), "UpdateMediaItem",
                "{\"id\":\"" + item + "\",\"changes\":{\"title\":\"Hacked\"}}"));
        assertThat(r.get(0).get("code").asString()).isEqualTo("NOT_FOUND");
        assertThat(lastItem(pull(laptop, 0)).get("title").asString()).isEqualTo("Dune");
    }

    @Test
    void largeLibrariesArriveInPagesWithoutGaps() throws Exception {
        List<String> commands = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            commands.add(addDune(UUID.randomUUID(), UUID.randomUUID())); // 30 items + 30 copies = 60 rows
        }
        push(laptop, commands.toArray(String[]::new));

        long since = 0;
        int received = 0;
        long lastVersion = 0;
        boolean more = true;
        while (more) {
            String res = mvc.perform(get("/api/sync/pull").param("since", String.valueOf(since)).param("limit", "7")
                    .cookie(laptop)).andReturn().getResponse().getContentAsString();
            JsonNode page = json.readTree(res);
            for (JsonNode c : page.get("changes")) {
                assertThat(c.get("version").asLong()).isGreaterThan(lastVersion);
                lastVersion = c.get("version").asLong();
                received++;
            }
            since = page.get("latestVersion").asLong();
            more = page.get("hasMore").asBoolean();
        }
        assertThat(received).isEqualTo(91); // 30 items + 30 copies + 30 history entries + the library policy
    }

    @Test
    void longPollingAnswersAsSoonAsTheLibraryChanges() throws Exception { // FR-78 behind buffering proxies
        long current = pull(laptop, 0).get("latestVersion").asLong();
        Cookie phone = TestAccounts.login(mvc, email);

        MvcResult waiting = mvc.perform(get("/api/sync/wait").param("since", String.valueOf(current)).cookie(phone))
                .andExpect(request().asyncStarted()).andReturn();
        push(laptop, addDune(UUID.randomUUID(), UUID.randomUUID()));

        String answer = mvc.perform(asyncDispatch(waiting)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(answer).get("version").asLong()).isGreaterThan(current);

        // a device that is behind gets an answer at once
        MvcResult behind = mvc.perform(get("/api/sync/wait").param("since", "0").cookie(phone)).andReturn();
        String now = mvc.perform(asyncDispatch(behind)).andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(now).get("version").asLong()).isGreaterThan(current);
    }

    @Test
    void theLibraryPolicyIsSentToTheDevices() throws Exception { // needed offline (FR-79), shown in the settings
        JsonNode policy = null;
        for (JsonNode c : pull(laptop, 0).get("changes")) {
            if (c.get("type").asString().equals("libraryPolicy")) {
                policy = c.get("data");
            }
        }
        assertThat(policy).isNotNull();
        assertThat(policy.get("loanPeriodDays").asInt()).isEqualTo(14);
        assertThat(policy.get("blockingThreshold").asDouble()).isEqualTo(5.0);
    }

    @Test
    void syncNeedsALogin() throws Exception {
        mvc.perform(get("/api/sync/pull")).andExpect(status().isUnauthorized());
    }

    /** Only the media items and copies of a download (the library policy is always part of the first one). */
    private JsonNode catalog(JsonNode pulled) {
        var out = json.createArrayNode();
        for (JsonNode c : pulled.get("changes")) {
            String type = c.get("type").asString();
            if (type.equals("mediaItem") || type.equals("copy")) {
                out.add(c);
            }
        }
        return out;
    }

    private static JsonNode lastItem(JsonNode pulled) {
        JsonNode last = null;
        for (JsonNode c : pulled.get("changes")) {
            if (c.get("type").asString().equals("mediaItem")) {
                last = c.get("data");
            }
        }
        return last;
    }
}
