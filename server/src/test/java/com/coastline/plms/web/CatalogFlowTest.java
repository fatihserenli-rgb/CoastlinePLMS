package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** UC-5 Update or Remove Media Item: removal rules (FR-16, FR-17), lost/found and the copy history (FR-34). */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class CatalogFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;

    Cookie device;
    UUID item;
    UUID copy1;
    UUID copy2;

    @BeforeEach
    void dune() throws Exception {
        device = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        item = UUID.randomUUID();
        copy1 = UUID.randomUUID();
        copy2 = UUID.randomUUID();
        assertApplied(push(cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"Dune","authors":["Frank Herbert"]},
                 "firstCopy":{"id":"%s","shelfLocation":"A3","condition":"GOOD"}}""".formatted(item, copy1)),
                cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"WORN\"}".formatted(copy2, item))));
    }

    @Test
    void aRemovedCopyDisappearsOnAllDevicesAndKeepsItsHistory() throws Exception { // FR-16
        assertApplied(push(cmd("RemoveCopy", byId(copy2))));
        JsonNode copy = latest("copy", copy2);
        assertThat(copy.get("deleted").asBoolean()).isTrue();
        assertThat(historyOf(copy2)).containsExactly("ADDED", "REMOVED");
        assertThat(latest("copy", copy1).get("deleted").asBoolean()).isFalse();
    }

    @Test
    void removingAMediaItemRemovesItsCopies() throws Exception { // FR-16
        assertApplied(push(cmd("RemoveMediaItem", byId(item))));
        assertThat(latest("mediaItem", item).get("deleted").asBoolean()).isTrue();
        assertThat(latest("copy", copy1).get("deleted").asBoolean()).isTrue();
        assertThat(latest("copy", copy2).get("deleted").asBoolean()).isTrue();
    }

    @Test
    void aCopyOnLoanCannotBeRemoved() throws Exception { // FR-17
        jdbc.sql("UPDATE copy SET status = 'ON_LOAN' WHERE id = :id").param("id", copy1).update(); // lending: step 7
        JsonNode r = push(cmd("RemoveCopy", byId(copy1)), cmd("RemoveMediaItem", byId(item)));
        assertThat(r.get(0).get("code").asString()).isEqualTo("NOT_ALLOWED");
        assertThat(r.get(0).get("message").asString()).contains("on loan");
        assertThat(r.get(0).get("hint").asString()).contains("return");
        assertThat(r.get(1).get("code").asString()).isEqualTo("NOT_ALLOWED");
        assertThat(latest("mediaItem", item).get("deleted").asBoolean()).isFalse();
    }

    @Test
    void aCopyHeldForAReservationCannotBeRemoved() throws Exception { // FR-17
        jdbc.sql("UPDATE copy SET status = 'HELD' WHERE id = :id").param("id", copy1).update(); // reservations: step 8
        JsonNode r = push(cmd("RemoveCopy", byId(copy1)));
        assertThat(r.get(0).get("message").asString()).contains("held");
    }

    @Test
    void lostAndFoundAreRecordedInTheHistory() throws Exception { // FR-34, Figure 3.13
        assertApplied(push(cmd("MarkCopyLost", byId(copy1))));
        assertThat(latest("copy", copy1).get("data").get("status").asString()).isEqualTo("LOST");
        assertApplied(push(cmd("MarkCopyFound", byId(copy1))));
        assertThat(latest("copy", copy1).get("data").get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(historyOf(copy1)).containsExactly("ADDED", "LOST", "FOUND");

        // only a lost copy can be found
        JsonNode r = push(cmd("MarkCopyFound", byId(copy2)));
        assertThat(r.get(0).get("status").asString()).isEqualTo("APPLIED"); // already available: nothing to do
        jdbc.sql("UPDATE copy SET status = 'ON_LOAN' WHERE id = :id").param("id", copy2).update();
        assertThat(push(cmd("MarkCopyLost", byId(copy2))).get(0).get("code").asString()).isEqualTo("NOT_ALLOWED");
    }

    @Test
    void aDamagedCopyIsRecordedInTheHistory() throws Exception { // FR-34
        assertApplied(push(cmd("UpdateCopy", "{\"id\":\"%s\",\"changes\":{\"condition\":\"DAMAGED\",\"shelfLocation\":\"B1\"}}"
                .formatted(copy1))));
        List<String> texts = new ArrayList<>();
        for (JsonNode c : pull().get("changes")) {
            if (c.get("type").asString().equals("copyEvent") && c.get("data").get("copyId").asString().equals(copy1.toString())
                    && c.get("data").get("kind").asString().equals("CHANGED")) {
                texts.add(c.get("data").get("description").asString());
            }
        }
        assertThat(texts).containsExactly("Condition Good → Damaged, shelf A3 → B1");
    }

    // ------------------------------------------------------------------ helpers

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload
                + ",\"createdAt\":\"2026-11-01T09:00:00Z\"}";
    }

    private static String byId(UUID id) {
        return "{\"id\":\"" + id + "\"}";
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

    private JsonNode pull() throws Exception {
        return json.readTree(mvc.perform(get("/api/sync/pull").param("since", "0").cookie(device))
                .andReturn().getResponse().getContentAsString());
    }

    private JsonNode latest(String type, UUID id) throws Exception {
        JsonNode found = null;
        for (JsonNode c : pull().get("changes")) {
            if (c.get("type").asString().equals(type) && c.get("id").asString().equals(id.toString())) {
                found = c;
            }
        }
        assertThat(found).as(type + " " + id).isNotNull();
        return found;
    }

    private List<String> historyOf(UUID copyId) throws Exception {
        List<String> kinds = new ArrayList<>();
        for (JsonNode c : pull().get("changes")) {
            if (c.get("type").asString().equals("copyEvent")
                    && c.get("data").get("copyId").asString().equals(copyId.toString())) {
                kinds.add(c.get("data").get("kind").asString());
            }
        }
        return kinds;
    }
}
