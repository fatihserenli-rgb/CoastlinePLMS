package com.coastline.plms.web;

import static com.coastline.plms.support.TestAccounts.json;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.application.library.DevClockControl;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * UC-7 Lend Copy, UC-8 Return Copy and UC-10 Renew Loan (FR-27 – FR-35) through the sync interface, with the
 * developer clock of the library (scenarios lendDune and lateReturnWithFine of the RAD).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class LoanFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;

    Cookie device;
    UUID dune;
    UUID dune1;
    UUID dune2;
    UUID mehmet;
    UUID elif;

    @BeforeEach
    void library() throws Exception {
        device = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        setDate("2026-11-01");
        dune = UUID.randomUUID();
        dune1 = UUID.randomUUID();
        dune2 = UUID.randomUUID();
        mehmet = UUID.randomUUID();
        elif = UUID.randomUUID();
        assertApplied(push(addBook(dune, "Dune", dune1),
                cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"WORN\"}".formatted(dune2, dune)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Mehmet Kaya\",\"email\":\"mehmet@example.com\"}"
                        .formatted(mehmet)),
                cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"Elif Şahin\",\"phone\":\"0533 444 55 66\"}"
                        .formatted(elif))));
    }

    @Test
    void scenarioLendDune() throws Exception { // UC-7, FR-27, FR-29, FR-35
        // Mehmet already has 2 loans (2 of 5 allowed loans)
        lendNewBook("Neuromancer", mehmet);
        lendNewBook("Sapiens", mehmet);

        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet)));
        JsonNode l = latest("loan", loan);
        assertThat(l.get("loanDate").asString()).isEqualTo("2026-11-01");
        assertThat(l.get("dueDate").asString()).isEqualTo("2026-11-15");
        assertThat(l.get("returnDate").isNull()).isTrue();
        assertThat(l.get("renewalCount").asInt()).isZero();
        assertThat(l.get("mediaItemId").asString()).isEqualTo(dune.toString());
        // decision 4: the loan keeps the policy values
        assertThat(l.get("terms").get("loanPeriodDays").asInt()).isEqualTo(14);
        assertThat(l.get("terms").get("maxRenewals").asInt()).isEqualTo(2);
        assertThat(l.get("terms").get("dailyFineRate").asDouble()).isEqualTo(2.0);

        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("ON_LOAN");
        assertThat(eventsOf(dune1)).contains("LENT: Lent to Mehmet Kaya, due 15.11.2026");

        // Elif borrows copy 2: no copy of Dune is available any more
        assertApplied(push(lend(UUID.randomUUID(), dune2, elif)));
        assertThat(latest("copy", dune2).get("status").asString()).isEqualTo("ON_LOAN");
    }

    @Test
    void refusalsWhenLending() throws Exception { // FR-28, UC-7 3a
        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet)));
        // the copy is on loan
        assertRejected(push(lend(UUID.randomUUID(), dune1, elif)), "COPY_NOT_AVAILABLE", "The copy is already on loan.");

        // borrowing limit
        assertApplied(push(cmd("UpdatePolicy", "{\"changes\":{\"borrowingLimit\":1}}")));
        assertRejected(push(lend(UUID.randomUUID(), dune2, mehmet)), "BORROWING_LIMIT_REACHED",
                "Mehmet Kaya has reached the borrowing limit (1 of 1 loans).");

        // deactivated patron
        assertApplied(push(cmd("DeactivatePatron", byId(elif))));
        assertRejected(push(lend(UUID.randomUUID(), dune2, elif)), "NOT_ALLOWED",
                "Elif Şahin is deactivated and cannot borrow.");

        // nothing was created
        assertThat(latest("copy", dune2).get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(changes().valueStream().filter(c -> c.get("type").asString().equals("loan")).count()).isEqualTo(1);
    }

    @Test
    void scenarioLateReturn() throws Exception { // lateReturnWithFine steps 2, 3 and 5
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet)));

        // 16 November: the loan is overdue, Mehmet is blocked
        setDate("2026-11-16");
        assertRejected(push(lend(UUID.randomUUID(), dune2, mehmet)), "PATRON_BLOCKED",
                "Mehmet Kaya is blocked: 1 overdue loan.");
        assertRejected(push(cmd("RenewLoan", byId(loan))), "PATRON_BLOCKED", "Mehmet Kaya is blocked: 1 overdue loan.");

        // 19 November: Mehmet returns copy 1
        setDate("2026-11-19");
        assertApplied(push(cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(loan))));
        JsonNode l = latest("loan", loan);
        assertThat(l.get("returnDate").asString()).isEqualTo("2026-11-19");
        assertThat(l.get("lost").asBoolean()).isFalse();
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(eventsOf(dune1)).contains("RETURNED: Returned by Mehmet Kaya, 4 days late, late fine 6,00 TL");

        // no overdue loan any more, but the fine of 6 TL blocks (step 8); once paid, Mehmet can borrow again
        assertRejected(push(lend(UUID.randomUUID(), dune2, mehmet)), "PATRON_BLOCKED",
                "Mehmet Kaya is blocked: unpaid fines of 6,00 TL (blocking threshold 5,00 TL).");
        String fine = latest("fine", null).get("id").asString();
        assertApplied(push(cmd("RecordPayment",
                "{\"id\":\"%s\",\"paymentId\":\"%s\",\"amount\":6}".formatted(fine, UUID.randomUUID()))));
        assertApplied(push(lend(UUID.randomUUID(), dune2, mehmet)));
        // returning twice changes nothing (e.g. recorded on two devices)
        assertApplied(push(cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(loan))));
        assertThat(latest("loan", loan).get("returnDate").asString()).isEqualTo("2026-11-19");
    }

    @Test
    void renewals() throws Exception { // UC-10, FR-32, FR-33, decisions 4 and 5
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet)));
        // a later policy change does not change the loan
        assertApplied(push(cmd("UpdatePolicy", "{\"changes\":{\"loanPeriodDays\":21,\"maxRenewals\":5}}")));

        setDate("2026-11-10");
        assertApplied(push(cmd("RenewLoan", byId(loan))));
        JsonNode l = latest("loan", loan);
        assertThat(l.get("dueDate").asString()).isEqualTo("2026-11-29"); // 15.11. + 14 days
        assertThat(l.get("renewalCount").asInt()).isEqualTo(1);
        assertThat(eventsOf(dune1)).contains("RENEWED: Loan of Mehmet Kaya renewed (1 of 2), now due 29.11.2026");

        assertApplied(push(cmd("RenewLoan", byId(loan))));
        assertThat(latest("loan", loan).get("dueDate").asString()).isEqualTo("2026-12-13");
        assertRejected(push(cmd("RenewLoan", byId(loan))), "RENEWAL_NOT_ALLOWED",
                "The loan has reached the maximum of 2 renewals.");
    }

    @Test
    void lostAndDamagedCopies() throws Exception { // UC-8 1a and 2a, FR-34
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        assertApplied(push(lend(first, dune1, mehmet), lend(second, dune2, elif)));

        setDate("2026-11-05");
        assertApplied(push(cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":true}".formatted(first))));
        assertThat(latest("loan", first).get("lost").asBoolean()).isTrue();
        assertThat(latest("loan", first).get("returnDate").asString()).isEqualTo("2026-11-05");
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("LOST");
        assertThat(eventsOf(dune1)).contains("LOST: Lost during the loan to Mehmet Kaya; the loan was closed");

        assertApplied(push(cmd("ReturnCopy",
                "{\"id\":\"%s\",\"lost\":false,\"condition\":\"DAMAGED\"}".formatted(second))));
        JsonNode copy = latest("copy", dune2);
        assertThat(copy.get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(copy.get("condition").asString()).isEqualTo("DAMAGED");
        assertThat(eventsOf(dune2)).contains("RETURNED: Returned by Elif Şahin, condition Worn → Damaged");

        // decision 7: a lost copy that is found again is available
        assertApplied(push(cmd("MarkCopyFound", byId(dune1))));
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("AVAILABLE");
    }

    @Test
    void activeLoansPreventDeactivationAndRemoval() throws Exception { // FR-7, FR-16, FR-17
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet)));
        assertRejected(push(cmd("DeactivatePatron", byId(mehmet))), "NOT_ALLOWED",
                "Mehmet Kaya cannot be deactivated: 1 active loan.");
        assertRejected(push(cmd("RemoveCopy", byId(dune1))), "NOT_ALLOWED", "The copy is on loan and cannot be removed.");

        assertApplied(push(cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(loan))));
        assertApplied(push(cmd("DeactivatePatron", byId(mehmet))));
    }

    @Test
    void aLoanMadeOfflineKeepsTheDateOnTheDevice() throws Exception { // FR-27, FR-79
        JsonNode state = clockChange("{\"date\":\"2026-11-03\"}");
        java.time.Instant libraryNow = java.time.Instant.parse(state.get("now").asString());
        UUID offline = UUID.randomUUID();
        UUID implausible = UUID.randomUUID();
        // lent on the device two days ago (offline), sent now
        assertApplied(push(cmdAt("LendCopy", lendPayload(offline, dune1, mehmet),
                libraryNow.minus(java.time.Duration.ofDays(2)).toString())));
        assertThat(latest("loan", offline).get("loanDate").asString()).isEqualTo("2026-11-01");
        assertThat(latest("loan", offline).get("dueDate").asString()).isEqualTo("2026-11-15");
        // a device clock in the future or far in the past is not believed
        assertApplied(push(cmdAt("LendCopy", lendPayload(implausible, dune2, elif), "2030-01-01T09:00:00Z")));
        assertThat(latest("loan", implausible).get("loanDate").asString()).isEqualTo("2026-11-03");
        UUID old = UUID.randomUUID();
        UUID copy = UUID.randomUUID();
        assertApplied(push(addBook(UUID.randomUUID(), "Sapiens", copy),
                cmdAt("LendCopy", lendPayload(old, copy, elif), "2026-08-01T09:00:00Z")));
        assertThat(latest("loan", old).get("loanDate").asString()).isEqualTo("2026-11-03");
    }

    @Test
    void theSameLoanSentTwiceIsCreatedOnce() throws Exception {
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet)));
        assertApplied(push(lend(loan, dune1, mehmet))); // a new command with the same loan
        assertThat(eventsOf(dune1).stream().filter(e -> e.startsWith("LENT")).count()).isEqualTo(1);
    }

    @Test
    void theDeveloperClockBelongsToOneLibrary() throws Exception { // step 7
        JsonNode state = json.readTree(mvc.perform(get("/api/dev/clock").cookie(device)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertThat(state.get("enabled").asBoolean()).isTrue();
        assertThat(state.get("today").asString()).isEqualTo("2026-11-01");

        // the devices receive the offset with the synchronisation
        JsonNode clock = latest("libraryClock", null);
        assertThat(clock.get("offsetSeconds").asLong()).isEqualTo(state.get("offsetSeconds").asLong());

        // the clock moves by days and back to the real time
        state = clockChange("{\"days\":7}");
        assertThat(state.get("today").asString()).isEqualTo("2026-11-08");
        state = clockChange("{\"reset\":true}");
        assertThat(state.get("offsetSeconds").asLong()).isZero();

        // another library keeps the real date
        Cookie other = TestAccounts.newLibrarian(mvc, mails, TestAccounts.newEmail());
        setDate("2030-01-01");
        JsonNode otherState = json.readTree(mvc.perform(get("/api/dev/clock").cookie(other))
                .andReturn().getResponse().getContentAsString());
        assertThat(otherState.get("offsetSeconds").asLong()).isZero();
    }

    @Test
    void theDeveloperClockIsRefusedWhenTheToolsAreOff() {
        DevClockControl off = new DevClockControl(false, java.time.Clock.systemUTC(), null, null,
                new org.springframework.jdbc.datasource.DataSourceTransactionManager(), e -> {
                }, null);
        assertThat(off.enabled()).isFalse();
        assertThatThrownBy(() -> off.setDate(UUID.randomUUID(), LocalDate.parse("2026-11-01")))
                .isInstanceOf(DomainException.class)
                .satisfies(e -> assertThat(((DomainException) e).code()).isEqualTo(ErrorCode.FORBIDDEN))
                .hasMessage("The developer tools are turned off on this server.");
    }

    // ------------------------------------------------------------------ helpers

    private void lendNewBook(String title, UUID patron) throws Exception {
        UUID item = UUID.randomUUID();
        UUID copy = UUID.randomUUID();
        assertApplied(push(addBook(item, title, copy), lend(UUID.randomUUID(), copy, patron)));
    }

    private static String addBook(UUID item, String title, UUID firstCopy) {
        return cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"%s","authors":["Somebody"]},
                 "firstCopy":{"id":"%s","condition":"GOOD"}}""".formatted(item, title, firstCopy));
    }

    private static String lend(UUID loan, UUID copy, UUID patron) {
        return cmd("LendCopy", lendPayload(loan, copy, patron));
    }

    /** The device sends its own due date too; the server computes its own (FR-27). */
    private static String lendPayload(UUID loan, UUID copy, UUID patron) {
        return "{\"id\":\"%s\",\"copyId\":\"%s\",\"patronId\":\"%s\",\"dueDate\":\"1999-01-01\"}"
                .formatted(loan, copy, patron);
    }

    private void setDate(String date) throws Exception {
        clockChange("{\"date\":\"" + date + "\"}");
    }

    private JsonNode clockChange(String body) throws Exception {
        return json.readTree(mvc.perform(json(post("/api/dev/clock"), body).cookie(device))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    /** Without the time on the device: the server dates the change with the time of the library. */
    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    private static String cmdAt(String type, String payload, String createdAt) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload
                + ",\"createdAt\":\"" + createdAt + "\"}";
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

    private static void assertRejected(JsonNode results, String code, String message) {
        JsonNode r = results.get(0);
        assertThat(r.get("status").asString()).as(r.toString()).isEqualTo("REJECTED");
        assertThat(r.get("code").asString()).isEqualTo(code);
        assertThat(r.get("message").asString()).isEqualTo(message);
        assertThat(r.get("hint").asString()).isNotBlank(); // NFR-2
    }

    private JsonNode changes() throws Exception {
        return json.readTree(mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000").cookie(device))
                .andReturn().getResponse().getContentAsString()).get("changes");
    }

    /** The newest version of a row ({@code id} null: of any row of the type). */
    private JsonNode latest(String type, UUID id) throws Exception {
        JsonNode found = null;
        for (JsonNode c : changes()) {
            if (c.get("type").asString().equals(type) && (id == null || c.get("id").asString().equals(id.toString()))) {
                found = c.get("data");
            }
        }
        assertThat(found).as(type + " " + id).isNotNull();
        return found;
    }

    /** "KIND: description" of the history entries of a copy. */
    private List<String> eventsOf(UUID copy) throws Exception {
        List<String> out = new ArrayList<>();
        for (JsonNode c : changes()) {
            JsonNode d = c.get("data");
            if (c.get("type").asString().equals("copyEvent") && d.get("copyId").asString().equals(copy.toString())) {
                out.add(d.get("kind").asString() + ": " + d.get("description").asString());
            }
        }
        return out;
    }
}
