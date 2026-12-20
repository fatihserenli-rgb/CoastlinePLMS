package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.support.FakeMetadataServices;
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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * UC-4 Retrieve Online Metadata (FR-21 – FR-25) against stand-ins of Google Books and OMDb, the API keys
 * (NFR-20) and storing accepted metadata with the media item (FR-23, FR-26).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class MetadataFlowTest {

    static final FakeMetadataServices services = FakeMetadataServices.get();

    @DynamicPropertySource
    static void services(DynamicPropertyRegistry registry) {
        registry.add("plms.metadata.google-books-url", services::googleBooksUrl);
        registry.add("plms.metadata.omdb-url", services::omdbUrl);
        registry.add("plms.metadata.google-books-key", () -> "");
        registry.add("plms.metadata.timeout", () -> "1500ms");
    }

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;

    Cookie device;

    @BeforeEach
    void librarian() throws Exception {
        services.reset();
        device = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
    }

    @Test
    void aBookIsFoundByIsbn() throws Exception { // FR-21, scenario addDuneWithOnlineMetadata
        JsonNode results = body(mvc.perform(get("/api/metadata/book").param("isbn", "978-0-441-01359-3").cookie(device))
                .andExpect(status().isOk())).get("results");
        assertThat(results).hasSize(1);
        JsonNode dune = results.get(0);
        assertThat(dune.get("source").asString()).isEqualTo("GOOGLE_BOOKS");
        assertThat(dune.get("title").asString()).isEqualTo("Dune");
        assertThat(dune.get("authors").get(0).asString()).isEqualTo("Frank Herbert");
        assertThat(dune.get("publisher").asString()).isEqualTo("Penguin");
        assertThat(dune.get("year").asInt()).isEqualTo(2005);
        assertThat(dune.get("pageCount").asInt()).isEqualTo(896);
        assertThat(dune.get("isbn").asString()).isEqualTo("9780441013593");
        assertThat(dune.get("genre").asString()).isEqualTo("Fiction");
        assertThat(dune.get("language").asString()).isEqualTo("English");
        assertThat(dune.get("synopsis").asString())
                .isEqualTo("Set on the desert planet Arrakis, Dune is the story of Paul Atreides.\nHerbert's masterpiece.");
        assertThat(dune.get("coverImage").asString())
                .startsWith("https://books.google.com/books/content?id=B1hSG45JCX4C").doesNotContain("edge=curl");
        assertThat(dune.get("averageRating").asDouble()).isEqualTo(4.5);
        assertThat(dune.get("ratingScale").asInt()).isEqualTo(5);
        assertThat(dune.get("ratingCount").asInt()).isEqualTo(1234);
        assertThat(dune.get("sourceLink").asString()).isEqualTo("https://books.google.com/books/about/Dune.html?id=B1hSG45JCX4C");
        assertThat(services.requests).anyMatch(q -> q.contains("q=isbn:9780441013593"));
    }

    @Test
    void aBookIsFoundByTitleAndAuthor() throws Exception {
        JsonNode results = body(mvc.perform(get("/api/metadata/book").param("title", "dune").param("author", "herbert")
                .cookie(device)).andExpect(status().isOk())).get("results");
        assertThat(results).hasSize(2);
        assertThat(results.get(1).get("title").asString()).isEqualTo("Dune Messiah");
        assertThat(results.get(1).get("synopsis").isNull()).isTrue();
        assertThat(services.requests).anyMatch(q -> q.contains("q=intitle:dune inauthor:herbert"));
    }

    @Test
    void booksAreFoundByAuthorAlone() throws Exception {
        JsonNode results = body(mvc.perform(get("/api/metadata/book").param("author", "frank herbert").cookie(device))
                .andExpect(status().isOk())).get("results");
        assertThat(results).hasSize(2);
        assertThat(services.requests).anyMatch(q -> q.startsWith("q=inauthor:frank herbert&maxResults=10"));

        JsonNode error = body(mvc.perform(get("/api/metadata/book").param("title", " ").cookie(device))
                .andExpect(status().isBadRequest()));
        assertThat(error.get("message").asString()).isEqualTo("Enter an ISBN, a title or an author to search for.");
    }

    @Test
    void noResultIsAnEmptyList() throws Exception {
        JsonNode results = body(mvc.perform(get("/api/metadata/book").param("isbn", "9780140449136").cookie(device))
                .andExpect(status().isOk())).get("results");
        assertThat(results).isEmpty();
    }

    @Test
    void aSlowServiceIsGivenUpAfterTheTimeLimit() throws Exception { // FR-25, NFR-10
        services.delayMs = 4000;
        long start = System.nanoTime();
        JsonNode error = body(mvc.perform(get("/api/metadata/book").param("isbn", "9780441013593").cookie(device))
                .andExpect(status().isServiceUnavailable()));
        long ms = (System.nanoTime() - start) / 1_000_000;
        assertThat(error.get("code").asString()).isEqualTo("METADATA_UNAVAILABLE");
        assertThat(error.get("message").asString()).isEqualTo("Google Books did not answer within 2 seconds.");
        assertThat(error.get("hint").asString()).contains("enter the details yourself");
        assertThat(ms).isLessThan(3000);
    }

    @Test
    void theSharedGoogleQuotaLeadsToTheKeySetting() throws Exception {
        services.googleQuotaUsedUp = true;
        JsonNode error = body(mvc.perform(get("/api/metadata/book").param("isbn", "9780441013593").cookie(device))
                .andExpect(status().isServiceUnavailable()));
        assertThat(error.get("message").asString()).contains("requests without an API key");
        assertThat(error.get("hint").asString()).contains("Settings → Online details");

        // a wrong key is refused, a right one is saved and used
        JsonNode refused = body(mvc.perform(json(put("/api/metadata/keys/google-books"),
                "{\"key\":\"" + FakeMetadataServices.BAD_GOOGLE_KEY + "\"}").cookie(device))
                .andExpect(status().isBadRequest()));
        assertThat(refused.get("message").asString()).contains("API key not valid");
        mvc.perform(json(put("/api/metadata/keys/google-books"), "{\"key\":\"my-google-key-1234\"}").cookie(device))
                .andExpect(status().isOk());
        mvc.perform(get("/api/metadata/book").param("isbn", "9780441013593").cookie(device))
                .andExpect(status().isOk());
        assertThat(services.requests.get(services.requests.size() - 1)).contains("key=my-google-key-1234");
    }

    @Test
    void dvdsNeedAnOmdbKey() throws Exception { // NFR-20
        JsonNode error = body(mvc.perform(get("/api/metadata/dvd").param("title", "Interstellar").cookie(device))
                .andExpect(status().isConflict()));
        assertThat(error.get("code").asString()).isEqualTo("METADATA_KEY_MISSING");
        assertThat(error.get("hint").asString()).contains("Settings → Online details");

        JsonNode refused = body(mvc.perform(json(put("/api/metadata/keys/omdb"), "{\"key\":\"wrong-key-1\"}")
                .cookie(device)).andExpect(status().isBadRequest()));
        assertThat(refused.get("message").asString()).isEqualTo("OMDb does not accept this key: Invalid API key!");

        JsonNode saved = body(mvc.perform(json(put("/api/metadata/keys/omdb"),
                "{\"key\":\"" + FakeMetadataServices.OMDB_KEY + "\"}").cookie(device)).andExpect(status().isOk()));
        assertThat(saved.get("checked").asBoolean()).isTrue();
        JsonNode keys = body(mvc.perform(get("/api/metadata/keys").cookie(device)).andExpect(status().isOk()));
        assertThat(keys.get("omdb").get("saved").asBoolean()).isTrue();
        assertThat(keys.get("omdb").get("ending").asString()).isEqualTo("-key");
        assertThat(keys.toString()).doesNotContain(FakeMetadataServices.OMDB_KEY); // the key stays on the server
        assertThat(keys.get("googleBooks").get("saved").asBoolean()).isFalse();
    }

    @Test
    void aDvdIsFoundByTitle() throws Exception { // FR-22
        saveOmdbKey();
        JsonNode results = body(mvc.perform(get("/api/metadata/dvd").param("title", "Interstellar").cookie(device))
                .andExpect(status().isOk())).get("results");
        assertThat(results).as(services.requests.toString()).hasSize(1); // the game is left out
        JsonNode film = results.get(0);
        assertThat(film.get("source").asString()).isEqualTo("OMDB");
        assertThat(film.get("director").asString()).isEqualTo("Christopher Nolan");
        assertThat(film.get("year").asInt()).isEqualTo(2014);
        assertThat(film.get("runtimeMinutes").asInt()).isEqualTo(169);
        assertThat(film.get("genre").asString()).isEqualTo("Adventure");
        assertThat(film.get("studio").isNull()).isTrue(); // "N/A"
        assertThat(film.get("coverImage").asString()).isEqualTo("https://m.media-amazon.com/images/M/interstellar.jpg");
        assertThat(film.get("averageRating").asDouble()).isEqualTo(8.7);
        assertThat(film.get("ratingScale").asInt()).isEqualTo(10);
        assertThat(film.get("ratingCount").asInt()).isEqualTo(2134567);
        assertThat(film.get("sourceLink").asString()).isEqualTo("https://www.imdb.com/title/tt0816692/");

        JsonNode series = body(mvc.perform(get("/api/metadata/dvd").param("title", "Breaking Bad").cookie(device))
                .andExpect(status().isOk())).get("results").get(0);
        assertThat(series.get("year").asInt()).isEqualTo(2008);
        assertThat(series.get("director").isNull()).isTrue();
        assertThat(series.get("language").asString()).isEqualTo("English");
        assertThat(series.get("coverImage").isNull()).isTrue();

        mvc.perform(delete("/api/metadata/keys/omdb").header("X-PLMS-Client", "test").cookie(device))
                .andExpect(status().isOk());
        mvc.perform(get("/api/metadata/dvd").param("title", "Interstellar").cookie(device))
                .andExpect(status().isConflict());
    }

    @Test
    void acceptedMetadataIsStoredWithTheItemAndSynchronised() throws Exception { // FR-23, FR-26
        UUID id = UUID.randomUUID();
        String meta = """
                {"source":"GOOGLE_BOOKS","synopsis":"Set on Arrakis.","coverImage":"https://books.google.com/c.jpg",
                 "averageRating":4.5,"ratingScale":5,"ratingCount":1234,
                 "sourceLink":"https://books.google.com/books?id=B1hSG45JCX4C","retrievedOn":"2026-11-10"}""";
        assertApplied(push(cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"Dune","authors":["Frank Herbert"],"onlineMetadata":%s},
                 "firstCopy":{"id":"%s","condition":"GOOD"}}""".formatted(id, meta, UUID.randomUUID()))));
        JsonNode m = item(id).get("onlineMetadata");
        assertThat(m.get("synopsis").asString()).isEqualTo("Set on Arrakis.");
        assertThat(m.get("ratingCount").asInt()).isEqualTo(1234);
        assertThat(m.get("retrievedOn").asString()).isEqualTo("2026-11-10");

        // "Refresh info" (UC-5) changes the metadata like any other field
        assertApplied(push(cmd("UpdateMediaItem", """
                {"id":"%s","changes":{"onlineMetadata":{"source":"GOOGLE_BOOKS","synopsis":"New text.",
                 "sourceLink":"https://books.google.com/x","retrievedOn":"2026-11-11"}}}""".formatted(id))));
        m = item(id).get("onlineMetadata");
        assertThat(m.get("synopsis").asString()).isEqualTo("New text.");
        assertThat(m.get("coverImage").isNull()).isTrue();

        // links that are not https are refused
        JsonNode r = push(cmd("UpdateMediaItem", """
                {"id":"%s","changes":{"onlineMetadata":{"source":"GOOGLE_BOOKS","coverImage":"javascript:alert(1)"}}}"""
                .formatted(id)));
        assertThat(r.get(0).get("status").asString()).isEqualTo("REJECTED");
        assertThat(r.get(0).get("message").asString()).contains("https");

        assertApplied(push(cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"onlineMetadata\":null}}".formatted(id))));
        assertThat(item(id).get("onlineMetadata").isNull()).isTrue();
    }

    // ------------------------------------------------------------------ helpers

    private void saveOmdbKey() throws Exception {
        mvc.perform(json(put("/api/metadata/keys/omdb"), "{\"key\":\"" + FakeMetadataServices.OMDB_KEY + "\"}")
                .cookie(device)).andExpect(status().isOk());
    }

    private JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload
                + ",\"createdAt\":\"2026-11-10T09:00:00Z\"}";
    }

    private JsonNode push(String... commands) throws Exception {
        return body(mvc.perform(json(post("/api/sync/push"), "{\"commands\":[" + String.join(",", commands) + "]}")
                .cookie(device)).andExpect(status().isOk())).get("results");
    }

    private static void assertApplied(JsonNode results) {
        for (JsonNode r : results) {
            assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("APPLIED");
        }
    }

    private JsonNode item(UUID id) throws Exception {
        JsonNode found = null;
        for (JsonNode c : body(mvc.perform(get("/api/sync/pull").param("since", "0").cookie(device))).get("changes")) {
            if (c.get("type").asString().equals("mediaItem") && c.get("id").asString().equals(id.toString())) {
                found = c.get("data");
            }
        }
        assertThat(found).isNotNull();
        return found;
    }
}
