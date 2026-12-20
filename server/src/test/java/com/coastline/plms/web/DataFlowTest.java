package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipInputStream;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.application.data.BackupControl;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * UC-19 Back Up, Import and Export Data (FR-67 – FR-69, FR-77, NFR-5, NFR-7, NFR-22) and the deletion of personal data
 * (NFR-26, KVKK).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class DataFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;
    @Autowired
    MutableClock clock;
    @Autowired
    BackupControl backups;
    @Autowired
    JdbcClient jdbc;

    String email;
    Cookie device;
    UUID dune = UUID.randomUUID();
    UUID dune1 = UUID.randomUUID();
    UUID dune2 = UUID.randomUUID();
    UUID mehmet = UUID.randomUUID();
    UUID loan = UUID.randomUUID();
    UUID list = UUID.randomUUID();

    @BeforeEach
    void library() throws Exception {
        email = TestAccounts.newEmail();
        device = TestAccounts.newLibrarian(mvc, mails, email);
        assertApplied(push(device, cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"Dune","authors":["Frank Herbert"],"tags":["sci-fi","classic"],
                 "pageCount":412,"isbn":"9780441172719"},
                 "firstCopy":{"id":"%s","shelfLocation":"A3","condition":"GOOD"}}""".formatted(dune, dune1)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Mehmet Kaya\",\"email\":\"mehmet@example.com\"}"
                        .formatted(mehmet)),
                cmd("LendCopy", "{\"id\":\"%s\",\"copyId\":\"%s\",\"patronId\":\"%s\"}".formatted(loan, dune1, mehmet)),
                cmd("CreateList", "{\"id\":\"%s\",\"name\":\"Sci-Fi Weekend\"}".formatted(list)),
                cmd("AddToList", "{\"id\":\"%s\",\"mediaItemIds\":[\"%s\"]}".formatted(list, dune)),
                cmd("LogSession", "{\"id\":\"%s\",\"sessionId\":\"%s\",\"amount\":100,\"durationMinutes\":120}"
                        .formatted(dune, UUID.randomUUID()))));
        // copy 2 later (the test clock stands still within a push)
        assertApplied(push(device, cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"WORN\"}"
                .formatted(dune2, dune))));
    }

    @Test
    void backUpAndRestore() throws Exception { // FR-67, FR-68, UC-19 steps 2–3
        byte[] file = backupFile(device);
        JsonNode doc = json.readTree(file);
        assertThat(doc.get("format").asString()).isEqualTo("plms-backup");
        assertThat(doc.get("counts").get("media_item").asInt()).isEqualTo(1);
        assertThat(doc.get("counts").get("copy").asInt()).isEqualTo(2);
        assertThat(doc.get("counts").get("loan").asInt()).isEqualTo(1);
        assertThat(doc.get("counts").get("progress_session").asInt()).isEqualTo(1);
        assertThat(doc.get("data").get("library_policy").get("loan_period_days").asString()).isEqualTo("14");
        assertThat(epoch(device)).isZero();

        // the library changes after the backup …
        UUID neuromancer = UUID.randomUUID();
        assertApplied(push(device, cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"Neuromancer","authors":["William Gibson"]}}"""
                .formatted(neuromancer)),
                cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"title\":\"Dune (changed)\"}}".formatted(dune)),
                cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(loan))));

        // … and is restored: the data of the backup replaces it
        JsonNode result = read(restore(device, file).andExpect(status().isOk()));
        assertThat(result.get("counts").get("media_item").asInt()).isEqualTo(1);
        assertThat(epoch(device)).isEqualTo(1); // the devices download everything again
        Map<String, JsonNode> rows = latest(device);
        assertThat(rows.get(dune.toString()).get("title").asString()).isEqualTo("Dune");
        assertThat(rows.get(dune.toString()).get("tags")).hasSize(2);
        assertThat(rows).doesNotContainKey(neuromancer.toString());
        assertThat(rows.get(loan.toString()).get("returnDate").isNull()).isTrue();
        assertThat(rows.get(dune1.toString()).get("status").asString()).isEqualTo("ON_LOAN");
        assertThat(rows.get(list.toString()).get("entries")).hasSize(1);
        assertThat(rows.get("progress:" + dune).get("currentPosition").asInt()).isEqualTo(100);
        assertThat(rows.get(mehmet.toString()).get("email").asString()).isEqualTo("mehmet@example.com");

        // the data before the restore was kept as an automatic backup: the restore can be undone
        JsonNode auto = read(mvc.perform(get("/api/data/auto-backups").cookie(device)).andExpect(status().isOk()));
        assertThat(auto).hasSize(1);
        assertThat(auto.get(0).get("reason").asString()).isEqualTo("BEFORE_RESTORE");
        read(mvc.perform(post("/api/data/auto-backups/" + auto.get(0).get("id").asString() + "/restore")
                .header("X-PLMS-Client", "test").cookie(device)).andExpect(status().isOk()));
        rows = latest(device);
        assertThat(rows).containsKey(neuromancer.toString());
        assertThat(rows.get(dune.toString()).get("title").asString()).isEqualTo("Dune (changed)");

        // the library works with the restored data
        assertApplied(push(device, cmd("UpdateMediaItem", "{\"id\":\"%s\",\"changes\":{\"genre\":\"SF\"}}".formatted(dune))));
    }

    @Test
    void aDamagedFileIsRefusedAndTheDataStays() throws Exception { // UC-19 3a, NFR-5
        byte[] file = backupFile(device);
        assertRefused(restore(device, "this is not json".getBytes(StandardCharsets.UTF_8)),
                "The file is not a PLMS backup.");
        assertRefused(restore(device, "{\"format\":\"something\"}".getBytes(StandardCharsets.UTF_8)),
                "The file is not a PLMS backup.");
        // a byte changed: the checksum does not match
        String text = new String(file, StandardCharsets.UTF_8).replace("\"Dune\"", "\"Dume\"");
        assertRefused(restore(device, text.getBytes(StandardCharsets.UTF_8)), "The backup file is damaged.");
        // the file is cut off
        assertRefused(restore(device, java.util.Arrays.copyOf(file, file.length / 2)), "The file is not a PLMS backup.");
        // the checksum is right, but the data is not: an unknown status of a copy
        ObjectNode doc = (ObjectNode) json.readTree(file);
        ((ObjectNode) doc.get("data").get("copy").get(1)).put("status", "BROKEN");
        assertRefused(restore(device, withChecksum(doc)), "The backup file is damaged: its data could not be restored.");
        // a copy of an item that is not in the backup
        doc = (ObjectNode) json.readTree(file);
        ((ObjectNode) doc.get("data").get("copy").get(0)).put("media_item_id", UUID.randomUUID().toString());
        assertRefused(restore(device, withChecksum(doc)), "The backup file is damaged: its data could not be restored.");

        // nothing was changed
        assertThat(epoch(device)).isZero();
        assertThat(latest(device).get(dune.toString()).get("title").asString()).isEqualTo("Dune");
        assertThat(read(mvc.perform(get("/api/data/auto-backups").cookie(device)))).isEmpty();
    }

    @Test
    void aBackupOfAnotherLibrary() throws Exception { // FR-68
        byte[] file = backupFile(device);
        Cookie other = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        assertRefused(restore(other, file), "The backup contains records of another library.");
        // after the old account was deleted, its backup can be restored into a new one (moving the library)
        mvc.perform(json(post("/api/auth/delete-account"), "{\"password\":\"" + TestAccounts.PASSWORD + "\"}")
                .cookie(device)).andExpect(status().isNoContent());
        read(restore(other, file).andExpect(status().isOk()));
        assertThat(latest(other).get(dune.toString()).get("title").asString()).isEqualTo("Dune");
    }

    @Test
    void automaticBackups() throws Exception { // NFR-7
        UUID lib = libraryId();
        assertThat(backups.dailyBackups()).isPositive();
        int before = autoBackups().size();
        assertThat(before).isEqualTo(1);
        backups.dailyBackups(); // the same day: no second one
        assertThat(autoBackups()).hasSize(1);
        clock.advance(java.time.Duration.ofHours(25));
        backups.dailyBackups();
        assertThat(autoBackups()).hasSize(2);
        for (int i = 0; i < 8; i++) {
            clock.advance(java.time.Duration.ofMinutes(1));
            backups.makeAutoBackup(lib, "DAILY");
        }
        JsonNode list = autoBackups();
        assertThat(list).hasSize(7); // the seven most recent
        // an automatic backup can be downloaded as a backup file
        byte[] file = mvc.perform(get("/api/data/auto-backups/" + list.get(0).get("id").asString()).cookie(device))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertThat(json.readTree(file).get("format").asString()).isEqualTo("plms-backup");
    }

    @Test
    void exportToCsv() throws Exception { // FR-69, NFR-22
        Map<String, String> files = new HashMap<>();
        byte[] zip = mvc.perform(get("/api/data/export").cookie(device)).andExpect(status().isOk()).andReturn()
                .getResponse().getContentAsByteArray();
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (var e = z.getNextEntry(); e != null; e = z.getNextEntry()) {
                files.put(e.getName(), new String(z.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        assertThat(files).containsOnlyKeys("catalog.csv", "patrons.csv", "loans.csv");
        List<String> catalog = files.get("catalog.csv").lines().toList();
        assertThat(catalog.get(0)).startsWith("﻿Type,Title,Authors,ISBN"); // UTF-8 with a header row
        assertThat(catalog).hasSize(3); // one row per copy
        assertThat(catalog.get(1)).startsWith("Book,Dune,Frank Herbert,9780441172719,,,412,");
        assertThat(catalog.get(1)).contains(",sci-fi; classic,").endsWith(",1,A3,Good,,On loan");
        assertThat(catalog.get(2)).endsWith(",2,,Worn,,Available");
        assertThat(files.get("patrons.csv").lines().toList().get(1)).startsWith("Mehmet Kaya,mehmet@example.com,,Active,");
        assertThat(files.get("loans.csv").lines().toList().get(1)).startsWith("Dune,1,Mehmet Kaya,");
    }

    @Test
    void importACatalog() throws Exception { // FR-77, UC-19 step 5
        String csv = """
                Type,Title,Authors,ISBN,Year,Director,Runtime (minutes),Genre,Tags,Shelf,Condition,Acquired,Status
                Book,Neuromancer,William Gibson,,1984,,,Science fiction,cyberpunk; classic,B1,Good,2026-01-10,On loan
                Book,Neuromancer,William Gibson,,1984,,,Science fiction,,B2,Worn,,Available
                DVD,Interstellar,,,2014,Christopher Nolan,169,,,D1,New,,
                Magazine,National Geographic,,,,,,,,,,,
                Book,Sapiens,,,,,,,,A1,Good,,
                Book,"Kitap, Türkçe",Orhan Pamuk,,,,,,,C1,Shiny,,
                Book,1984,George Orwell,,1949,,,,,C2,Good,not a date,
                Book,Dune,Frank Herbert,,,,,,,A9,Good,,
                """;
        JsonNode r = read(mvc.perform(post("/api/data/import/catalog").contentType(MediaType.TEXT_PLAIN)
                .header("X-PLMS-Client", "test").content(csv.getBytes(StandardCharsets.UTF_8)).cookie(device))
                .andExpect(status().isOk()));
        assertThat(r.get("rows").asInt()).isEqualTo(8);
        // Neuromancer (2 copies), Interstellar (1), "Kitap, Türkçe" (no valid copy), 1984 (no valid copy)
        assertThat(r.get("items").asInt()).isEqualTo(4);
        assertThat(r.get("copies").asInt()).isEqualTo(3);
        List<String> problems = r.get("problems").valueStream()
                .map(p -> p.get("row").asInt() + ": " + p.get("message").asString()).toList();
        assertThat(problems).containsExactly(
                "5: The type “Magazine” is unknown; it must be Book or DVD.",
                "6: A book needs at least one author.",
                "7: The condition “Shiny” is unknown; it must be New, Good, Worn or Damaged.",
                "8: The acquisition date “not a date” is not a date like 2026-11-12.",
                "9: “Dune” is already in the catalog; it was not imported again.");
        Map<String, JsonNode> rows = latest(device);
        long neuromancers = rows.values().stream().filter(n -> "Neuromancer".equals(n.path("title").asString(null)))
                .count();
        assertThat(neuromancers).isEqualTo(1);

        // the same file again: nothing is doubled
        JsonNode again = read(mvc.perform(post("/api/data/import/catalog").contentType(MediaType.TEXT_PLAIN)
                .header("X-PLMS-Client", "test").content(csv.getBytes(StandardCharsets.UTF_8)).cookie(device)));
        assertThat(again.get("items").asInt()).isZero();

        // not a catalog file
        assertRefused(mvc.perform(post("/api/data/import/catalog").contentType(MediaType.TEXT_PLAIN)
                .header("X-PLMS-Client", "test").content("Name,E-mail\nMehmet,m@x.com").cookie(device)),
                "The file is not a catalog in the PLMS CSV format.");
    }

    @Test
    void theExportCanBeImportedIntoAnotherLibrary() throws Exception { // FR-69 → FR-77
        byte[] zip = mvc.perform(get("/api/data/export").cookie(device)).andReturn().getResponse()
                .getContentAsByteArray();
        String catalog = null;
        try (ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(zip))) {
            for (var e = z.getNextEntry(); e != null; e = z.getNextEntry()) {
                if (e.getName().equals("catalog.csv")) {
                    catalog = new String(z.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        Cookie other = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        JsonNode r = read(mvc.perform(post("/api/data/import/catalog").contentType(MediaType.TEXT_PLAIN)
                .header("X-PLMS-Client", "test").content(catalog.getBytes(StandardCharsets.UTF_8)).cookie(other)));
        assertThat(r.get("items").asInt()).isEqualTo(1);
        assertThat(r.get("copies").asInt()).isEqualTo(2);
        assertThat(r.get("problems")).isEmpty();
    }

    @Test
    void deletingThePersonalDataOfAPatron() throws Exception { // NFR-26, KVKK
        JsonNode refused = push(device, cmd("ErasePatron", "{\"id\":\"%s\"}".formatted(mehmet))).get(0);
        assertThat(refused.get("status").asString()).isEqualTo("REJECTED");
        assertThat(refused.get("message").asString())
                .isEqualTo("The personal data of Mehmet Kaya cannot be deleted yet: 1 active loan.");
        assertApplied(push(device, cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(loan))));
        assertApplied(push(device, cmd("ErasePatron", "{\"id\":\"%s\"}".formatted(mehmet))));

        Map<String, JsonNode> rows = latest(device);
        JsonNode p = rows.get(mehmet.toString());
        assertThat(p.get("name").asString()).isEqualTo("Deleted patron");
        assertThat(p.get("email").isNull()).isTrue();
        assertThat(p.get("status").asString()).isEqualTo("DEACTIVATED");
        // the loan stays for the history; no text names the patron any more
        assertThat(rows.get(loan.toString()).get("patronId").asString()).isEqualTo(mehmet.toString());
        String everything = mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000").cookie(device))
                .andReturn().getResponse().getContentAsString();
        assertThat(everything).doesNotContain("Mehmet").contains("Lent to a deleted patron");
        assertThat(jdbc.sql("SELECT count(*) FROM patron WHERE id = :id AND erased_on IS NOT NULL")
                .param("id", mehmet).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void deletingTheAccount() throws Exception { // NFR-26, KVKK
        UUID lib = libraryId();
        assertThat(read(mvc.perform(json(post("/api/auth/delete-account"), "{\"password\":\"wrong-pass\"}")
                .cookie(device)).andExpect(status().isBadRequest())).get("code").asString())
                .isEqualTo("WRONG_CURRENT_PASSWORD");
        mvc.perform(json(post("/api/auth/delete-account"), "{\"password\":\"" + TestAccounts.PASSWORD + "\"}")
                .cookie(device)).andExpect(status().isNoContent());
        mvc.perform(get("/api/auth/me").cookie(device)).andExpect(status().isUnauthorized());
        for (String table : List.of("library", "media_item", "patron", "loan", "progress")) {
            String column = table.equals("library") ? "id" : "library_id";
            assertThat(jdbc.sql("SELECT count(*) FROM " + table + " WHERE " + column + " = :lib").param("lib", lib)
                    .query(Long.class).single()).as(table).isZero();
        }
        assertThat(jdbc.sql("SELECT count(*) FROM user_account WHERE email = :e").param("e", email).query(Long.class)
                .single()).isZero();
        // the address can be registered again
        TestAccounts.newLibrarian(mvc, mails, email);
    }

    // ------------------------------------------------------------------ helpers

    private byte[] backupFile(Cookie c) throws Exception {
        return mvc.perform(get("/api/data/backup").cookie(c)).andExpect(status().isOk()).andReturn().getResponse()
                .getContentAsByteArray();
    }

    private ResultActions restore(Cookie c, byte[] content) throws Exception {
        return mvc.perform(post("/api/data/restore").contentType(MediaType.APPLICATION_JSON)
                .header("X-PLMS-Client", "test").content(content).cookie(c));
    }

    private byte[] withChecksum(ObjectNode doc) throws Exception {
        String data = json.writeValueAsString(doc.get("data"));
        doc.put("checksum", HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(data.getBytes(StandardCharsets.UTF_8))));
        return json.writeValueAsBytes(doc);
    }

    private void assertRefused(ResultActions r, String message) throws Exception {
        JsonNode body = read(r.andExpect(status().isBadRequest()));
        assertThat(body.get("message").asString()).isEqualTo(message);
        assertThat(body.get("hint").asString()).isNotBlank();
    }

    private JsonNode read(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    private int epoch(Cookie c) throws Exception {
        return read(mvc.perform(get("/api/sync/pull").param("since", "0").cookie(c))).get("epoch").asInt();
    }

    /** The newest data of every row (id → data; progress as "progress:<item>"). */
    private Map<String, JsonNode> latest(Cookie c) throws Exception {
        Map<String, JsonNode> rows = new HashMap<>();
        for (JsonNode ch : read(mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000")
                .cookie(c))).get("changes")) {
            String key = ch.get("type").asString().equals("progress") ? "progress:" + ch.get("id").asString()
                    : ch.get("id").asString();
            if (ch.get("deleted").asBoolean()) {
                rows.remove(key);
            } else {
                rows.put(key, ch.get("data"));
            }
        }
        return rows;
    }

    private JsonNode autoBackups() throws Exception {
        return read(mvc.perform(get("/api/data/auto-backups").cookie(device)).andExpect(status().isOk()));
    }

    private UUID libraryId() throws Exception {
        return UUID.fromString(read(mvc.perform(get("/api/auth/me").cookie(device))).get("library").get("id")
                .asString());
    }

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    private JsonNode push(Cookie c, String... commands) throws Exception {
        clock.advance(java.time.Duration.ofMillis(10));
        return read(mvc.perform(json(post("/api/sync/push"), "{\"commands\":[" + String.join(",", commands) + "]}")
                .cookie(c)).andExpect(status().isOk())).get("results");
    }

    private static void assertApplied(JsonNode results) {
        for (JsonNode r : results) {
            assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("APPLIED");
        }
    }
}
