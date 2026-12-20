package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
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

/** UC-14 Manage Custom Lists (FR-55 – FR-58), the personal rating and FR-16, scenario createSciFiList of the RAD. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class ListFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;
    @Autowired
    MutableClock clock;

    Cookie device;
    UUID dune = UUID.randomUUID();
    UUID neuromancer = UUID.randomUUID();
    UUID bladeRunner = UUID.randomUUID();
    UUID interstellar = UUID.randomUUID();

    @BeforeEach
    void catalog() throws Exception {
        device = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        assertApplied(push(book(dune, "Dune", "Frank Herbert"), book(neuromancer, "Neuromancer", "William Gibson"),
                dvd(bladeRunner, "Blade Runner 2049", "Denis Villeneuve"), dvd(interstellar, "Interstellar",
                        "Christopher Nolan")));
    }

    @Test
    void scenarioCreateSciFiList() throws Exception { // UC-14, FR-55 – FR-58
        UUID list = UUID.randomUUID();
        // 1. the custom list "Sci-Fi Weekend"
        assertApplied(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"  Sci-Fi Weekend \"}".formatted(list))));
        JsonNode l = latest(list);
        assertThat(l.get("name").asString()).isEqualTo("Sci-Fi Weekend");
        assertThat(l.get("sortOrder").asString()).isEqualTo("MANUAL");
        assertThat(l.get("entries")).isEmpty();

        // 2. Dune, Neuromancer and the DVDs Blade Runner 2049 and Interstellar; sorted by her personal rating
        assertApplied(push(addToList(list, dune, neuromancer), addToList(list, bladeRunner, interstellar)));
        assertThat(entries(list)).containsExactly(dune, neuromancer, bladeRunner, interstellar);
        assertApplied(push(rate(dune, 5), rate(interstellar, 4), rate(bladeRunner, 3)));
        assertApplied(push(cmd("UpdateList", "{\"id\":\"%s\",\"changes\":{\"sortOrder\":\"RATING\"}}".formatted(list))));
        assertThat(latest(list).get("sortOrder").asString()).isEqualTo("RATING");
        assertThat(latestItem(dune).get("personalRating").asInt()).isEqualTo(5);

        // 3. Neuromancer leaves the list but stays in the catalog (FR-57)
        assertApplied(push(cmd("RemoveFromList",
                "{\"id\":\"%s\",\"mediaItemId\":\"%s\"}".formatted(list, neuromancer))));
        assertThat(entries(list)).containsExactly(dune, bladeRunner, interstellar);
        assertThat(latestItem(neuromancer).get("title").asString()).isEqualTo("Neuromancer");
    }

    @Test
    void namesAreUnique() throws Exception { // FR-55, UC-14 1a
        UUID first = UUID.randomUUID();
        assertApplied(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"Sci-Fi Weekend\"}".formatted(first))));
        assertRejected(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"sci-fi  weekend\"}".formatted(UUID.randomUUID()))),
                "A list named “sci-fi weekend” already exists.");
        UUID second = UUID.randomUUID();
        assertApplied(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"To read\"}".formatted(second))));
        assertRejected(push(cmd("UpdateList",
                "{\"id\":\"%s\",\"changes\":{\"name\":\"Sci-Fi Weekend\"}}".formatted(second))),
                "A list named “Sci-Fi Weekend” already exists.");
        // renaming a list to its own name with other capitals is fine; a deleted list frees its name
        assertApplied(push(cmd("UpdateList",
                "{\"id\":\"%s\",\"changes\":{\"name\":\"SCI-FI Weekend\",\"description\":\"For November\"}}".formatted(first))));
        assertThat(latest(first).get("description").asString()).isEqualTo("For November");
        assertApplied(push(cmd("DeleteList", "{\"id\":\"%s\"}".formatted(first))));
        assertApplied(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"Sci-Fi Weekend\"}".formatted(UUID.randomUUID()))));
        // the same list sent twice is created once
        assertApplied(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"To read\"}".formatted(second))));
    }

    @Test
    void anItemInSeveralListsAndTheManualOrder() throws Exception { // FR-56, FR-58
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        assertApplied(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"A\"}".formatted(a)),
                cmd("CreateList", "{\"id\":\"%s\",\"name\":\"B\"}".formatted(b)),
                addToList(a, dune, neuromancer, interstellar), addToList(b, dune), addToList(a, dune)));
        assertThat(entries(a)).containsExactly(dune, neuromancer, interstellar);
        assertThat(entries(b)).containsExactly(dune);

        assertApplied(push(cmd("UpdateList", "{\"id\":\"%s\",\"changes\":{\"sortOrder\":\"TITLE\"}}".formatted(a)),
                cmd("ReorderList", "{\"id\":\"%s\",\"mediaItemIds\":[\"%s\",\"%s\"]}".formatted(a, interstellar, dune))));
        assertThat(entries(a)).containsExactly(interstellar, dune, neuromancer);
        assertThat(latest(a).get("sortOrder").asString()).isEqualTo("MANUAL");
    }

    @Test
    void deletingTheListOrTheItem() throws Exception { // FR-57, FR-16
        UUID list = UUID.randomUUID();
        assertApplied(push(cmd("CreateList", "{\"id\":\"%s\",\"name\":\"Sci-Fi Weekend\"}".formatted(list)),
                addToList(list, dune, neuromancer)));
        // FR-16: a removed item leaves every list
        assertApplied(push(cmd("RemoveMediaItem", "{\"id\":\"%s\"}".formatted(neuromancer))));
        assertThat(entries(list)).containsExactly(dune);
        // FR-57: the deleted list is gone on the devices, the items stay
        assertApplied(push(cmd("DeleteList", "{\"id\":\"%s\"}".formatted(list))));
        assertThat(lastChange(list).get("deleted").asBoolean()).isTrue();
        assertThat(latestItem(dune).get("title").asString()).isEqualTo("Dune");
        assertRejected(push(addToList(list, dune)), "The list does not exist (any more).");
    }

    @Test
    void thePersonalRatingIsOneToFiveStars() throws Exception { // FR-58, step 11
        assertRejected(push(rate(dune, 6)), "The personal rating must be between 1 and 5 stars.");
        assertApplied(push(rate(dune, 4)));
        assertApplied(push(cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"personalRating\":null}}".formatted(dune))));
        assertThat(latestItem(dune).get("personalRating").isNull()).isTrue();
    }

    // ------------------------------------------------------------------ helpers

    private static String book(UUID id, String title, String author) {
        return cmd("AddMediaItem", "{\"id\":\"%s\",\"item\":{\"kind\":\"BOOK\",\"title\":\"%s\",\"authors\":[\"%s\"]}}"
                .formatted(id, title, author));
    }

    private static String dvd(UUID id, String title, String director) {
        return cmd("AddMediaItem", "{\"id\":\"%s\",\"item\":{\"kind\":\"DVD\",\"title\":\"%s\",\"director\":\"%s\"}}"
                .formatted(id, title, director));
    }

    private static String rate(UUID item, int stars) {
        return cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"personalRating\":%d}}".formatted(item, stars));
    }

    private static String addToList(UUID list, UUID... items) {
        List<String> ids = java.util.Arrays.stream(items).map(i -> "\"" + i + "\"").toList();
        return cmd("AddToList", "{\"id\":\"%s\",\"mediaItemIds\":[%s]}".formatted(list, String.join(",", ids)));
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

    private static void assertRejected(JsonNode results, String message) {
        JsonNode r = results.get(0);
        assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("REJECTED");
        assertThat(r.get("message").asString()).isEqualTo(message);
        assertThat(r.get("hint").asString()).isNotBlank();
    }

    private JsonNode lastChange(UUID id) throws Exception {
        JsonNode changes = json.readTree(mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000")
                .cookie(device)).andReturn().getResponse().getContentAsString()).get("changes");
        JsonNode found = null;
        for (JsonNode c : changes) {
            if (c.get("id").asString().equals(id.toString())) {
                found = c;
            }
        }
        assertThat(found).as(id.toString()).isNotNull();
        return found;
    }

    private JsonNode latest(UUID list) throws Exception {
        JsonNode c = lastChange(list);
        assertThat(c.get("type").asString()).isEqualTo("customList");
        return c.get("data");
    }

    private JsonNode latestItem(UUID item) throws Exception {
        return lastChange(item).get("data");
    }

    private List<UUID> entries(UUID list) throws Exception {
        return latest(list).get("entries").valueStream().map(e -> UUID.fromString(e.get("mediaItemId").asString()))
                .toList();
    }
}
