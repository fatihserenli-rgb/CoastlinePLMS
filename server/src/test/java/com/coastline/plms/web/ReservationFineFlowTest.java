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
import com.coastline.plms.application.patron.PatronControl;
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
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * UC-9 Assess Fine, UC-11 Reserve Media Item and UC-12 Manage Fines (FR-36 – FR-45) through the sync interface, with
 * the developer clock of the library (scenarios reserveHotRead and lateReturnWithFine of the RAD).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class ReservationFineFlowTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    ObjectMapper json;
    @Autowired
    PatronControl patrons;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    MutableClock clock;

    Cookie device;
    UUID dune;
    UUID dune1;
    UUID dune2;
    UUID mehmet;
    UUID elif;
    UUID zeynep;
    UUID ali;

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
        ali = UUID.randomUUID();
        assertApplied(push(addBook(dune, "Dune", dune1)));
        assertApplied(push(
                cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"GOOD\"}".formatted(dune2, dune)),
                addPatron(mehmet, "Mehmet Kaya"), addPatron(elif, "Elif Şahin"), addPatron(zeynep, "Zeynep Arslan"),
                addPatron(ali, "Ali Demir")));
    }

    @Test
    void scenarioReserveHotRead() throws Exception { // UC-11, FR-36, FR-37
        // UC-11 2a: a copy is available
        assertRejected(push(reserve(UUID.randomUUID(), dune, zeynep)), "RESERVATION_NOT_ALLOWED",
                "A copy of “Dune” is available.");

        assertApplied(push(lend(UUID.randomUUID(), dune1, mehmet), lend(UUID.randomUUID(), dune2, elif)));
        // 8 November: both copies are on loan, Ayşe reserves Dune for Zeynep
        setDate("2026-11-08");
        UUID reservation = UUID.randomUUID();
        assertApplied(push(reserve(reservation, dune, zeynep)));
        JsonNode r = latest("reservation", reservation);
        assertThat(r.get("status").asString()).isEqualTo("WAITING");
        assertThat(r.get("requestDate").asString()).isEqualTo("2026-11-08");
        assertThat(r.get("mediaItemId").asString()).isEqualTo(dune.toString());
        assertThat(r.get("holdExpiryDate").isNull()).isTrue();

        // UC-11 2b: twice, or by a patron who has the item
        assertRejected(push(reserve(UUID.randomUUID(), dune, zeynep)), "RESERVATION_NOT_ALLOWED",
                "Zeynep Arslan has already reserved “Dune” (number 1 in the queue).");
        assertRejected(push(reserve(UUID.randomUUID(), dune, mehmet)), "RESERVATION_NOT_ALLOWED",
                "Mehmet Kaya already has “Dune” on loan.");
        // Ali is number 2
        assertApplied(push(reserve(UUID.randomUUID(), dune, ali)));
        assertRejected(push(reserve(UUID.randomUUID(), dune, ali)), "RESERVATION_NOT_ALLOWED",
                "Ali Demir has already reserved “Dune” (number 2 in the queue).");
        // the same reservation sent twice is created once
        assertApplied(push(reserve(reservation, dune, zeynep)));
    }

    @Test
    void scenarioLateReturnWithFine() throws Exception { // UC-8, UC-9, UC-12, FR-31, FR-38, FR-41, FR-42, FR-44
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet), lend(UUID.randomUUID(), dune2, elif)));
        setDate("2026-11-08");
        UUID reservation = UUID.randomUUID();
        assertApplied(push(reserve(reservation, dune, zeynep)));
        // FR-33: Zeynep is waiting, so Mehmet's loan cannot be renewed
        assertRejected(push(cmd("RenewLoan", byId(loan))), "RENEWAL_NOT_ALLOWED",
                "Another patron is waiting for this item (reservation).");

        // 19 November: Mehmet returns copy 1, four days late
        setDate("2026-11-19");
        UUID fineId = UUID.randomUUID();
        assertApplied(push(cmd("ReturnCopy",
                "{\"id\":\"%s\",\"lost\":false,\"fine\":{\"id\":\"%s\",\"amount\":1}}".formatted(loan, fineId))));

        // UC-9: 3 × 2 TL = 6 TL (the device's id is used, the amount is the server's)
        JsonNode fine = latest("fine", fineId);
        assertThat(fine.get("kind").asString()).isEqualTo("LATE_RETURN");
        assertThat(fine.get("amount").decimalValue()).isEqualByComparingTo("6");
        assertThat(fine.get("outstandingAmount").decimalValue()).isEqualByComparingTo("6");
        assertThat(fine.get("status").asString()).isEqualTo("UNPAID");
        assertThat(fine.get("issueDate").asString()).isEqualTo("2026-11-19");
        assertThat(fine.get("patronId").asString()).isEqualTo(mehmet.toString());
        assertThat(fine.get("loanId").asString()).isEqualTo(loan.toString());

        // UC-8 step 5: copy 1 is held for Zeynep until 22 November
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("HELD");
        JsonNode r = latest("reservation", reservation);
        assertThat(r.get("status").asString()).isEqualTo("READY");
        assertThat(r.get("copyId").asString()).isEqualTo(dune1.toString());
        assertThat(r.get("holdExpiryDate").asString()).isEqualTo("2026-11-22");
        assertThat(eventsOf(dune1)).contains("RETURNED: Returned by Mehmet Kaya, 4 days late, late fine 6,00 TL, "
                + "held for Zeynep Arslan until 22.11.2026");

        // FR-44: 6 TL is more than the threshold of 5 TL – Mehmet is blocked
        UUID book = UUID.randomUUID();
        UUID bookCopy = UUID.randomUUID();
        assertApplied(push(addBook(book, "Sapiens", bookCopy)));
        assertRejected(push(lend(UUID.randomUUID(), bookCopy, mehmet)), "PATRON_BLOCKED",
                "Mehmet Kaya is blocked: unpaid fines of 6,00 TL (blocking threshold 5,00 TL).");
        // UC-7 3b: the held copy is not lent to anybody else
        assertRejected(push(lend(UUID.randomUUID(), dune1, ali)), "COPY_NOT_AVAILABLE",
                "The copy is held for another patron's reservation.");

        // UC-12 2a, then step 5 of the scenario: Mehmet pays 6 TL
        assertRejected(push(pay(fineId, UUID.randomUUID(), "7")), "PAYMENT_TOO_LARGE",
                "The payment of 7,00 TL is more than the outstanding 6,00 TL.");
        UUID payment = UUID.randomUUID();
        assertApplied(push(pay(fineId, payment, "6")));
        fine = latest("fine", fineId);
        assertThat(fine.get("status").asString()).isEqualTo("PAID");
        assertThat(fine.get("outstandingAmount").decimalValue()).isZero();
        assertThat(fine.get("closedDate").asString()).isEqualTo("2026-11-19");
        assertThat(fine.get("payments")).hasSize(1);
        assertThat(fine.get("payments").get(0).get("amount").decimalValue()).isEqualByComparingTo("6");
        // the same payment sent twice is recorded once
        assertApplied(push(pay(fineId, payment, "6")));
        assertThat(latest("fine", fineId).get("payments")).hasSize(1);

        // Mehmet is Active again
        assertApplied(push(lend(UUID.randomUUID(), bookCopy, mehmet)));

        // UC-7 step 6: Zeynep borrows the held copy, her reservation is fulfilled
        setDate("2026-11-20");
        assertApplied(push(lend(UUID.randomUUID(), dune1, zeynep)));
        assertThat(latest("reservation", reservation).get("status").asString()).isEqualTo("FULFILLED");
        assertThat(latest("reservation", reservation).get("closedDate").asString()).isEqualTo("2026-11-20");
        assertThat(eventsOf(dune1)).contains("LENT: Lent to Zeynep Arslan, due 04.12.2026 (reservation fulfilled)");
    }

    @Test
    void noFineWithinTheGracePeriodAndPolicyOfTheLoan() throws Exception { // UC-9 1a, decision 4
        UUID inTime = UUID.randomUUID();
        UUID late = UUID.randomUUID();
        assertApplied(push(lend(inTime, dune1, mehmet), lend(late, dune2, elif)));
        // a later policy change does not change the fines of existing loans
        assertApplied(push(cmd("UpdatePolicy", "{\"changes\":{\"dailyFineRate\":10,\"gracePeriodDays\":0}}")));
        setDate("2026-11-16"); // one day late = within the grace period of the loan
        assertApplied(push(returnCopy(inTime)));
        setDate("2026-11-20"); // five days late, four beyond the grace period → 4 × 2 TL
        assertApplied(push(returnCopy(late)));
        List<JsonNode> fines = all("fine");
        assertThat(fines).hasSize(1);
        assertThat(fines.get(0).get("patronId").asString()).isEqualTo(elif.toString());
        assertThat(fines.get(0).get("amount").decimalValue()).isEqualByComparingTo("8");
        // both copies are available: nobody is waiting
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(latest("copy", dune2).get("status").asString()).isEqualTo("AVAILABLE");
    }

    @Test
    void partialPaymentsAndWaivers() throws Exception { // FR-42, FR-43, FR-44, UC-12 2b
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet)));
        setDate("2026-11-19");
        assertApplied(push(returnCopy(loan)));
        UUID fineId = UUID.fromString(all("fine").get(0).get("id").asString());

        assertApplied(push(pay(fineId, UUID.randomUUID(), "2.50")));
        JsonNode fine = latest("fine", fineId);
        assertThat(fine.get("status").asString()).isEqualTo("PARTIALLY_PAID");
        assertThat(fine.get("outstandingAmount").decimalValue()).isEqualByComparingTo("3.50");
        // decision 6: 3,50 TL is not more than 5 TL – Mehmet may borrow
        assertApplied(push(lend(UUID.randomUUID(), dune2, mehmet)));

        assertRejected(push(cmd("WaiveFine", "{\"id\":\"%s\",\"reason\":\"  \"}".formatted(fineId))), "VALIDATION",
                "Enter the reason for the waiver.");
        assertApplied(push(cmd("WaiveFine",
                "{\"id\":\"%s\",\"reason\":\"First late return\"}".formatted(fineId))));
        fine = latest("fine", fineId);
        assertThat(fine.get("status").asString()).isEqualTo("WAIVED");
        assertThat(fine.get("waiverReason").asString()).isEqualTo("First late return");
        assertRejected(push(pay(fineId, UUID.randomUUID(), "1")), "NOT_ALLOWED", "The fine was waived.");
    }

    @Test
    void holdsExpireAndPassToTheNextPatron() throws Exception { // FR-39, Figure 3.13
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet), lend(UUID.randomUUID(), dune2, elif)));
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        assertApplied(push(reserve(first, dune, zeynep)));
        setDate("2026-11-02");
        assertApplied(push(reserve(second, dune, ali)));
        setDate("2026-11-10");
        assertApplied(push(returnCopy(loan)));
        assertThat(latest("reservation", first).get("holdExpiryDate").asString()).isEqualTo("2026-11-13");

        // on the hold expiry date the copy is still held
        setDate("2026-11-13");
        assertThat(latest("reservation", first).get("status").asString()).isEqualTo("READY");
        // the day after, the next download ends the hold: Ali's reservation is Ready
        setDate("2026-11-14");
        assertThat(latest("reservation", first).get("status").asString()).isEqualTo("EXPIRED");
        assertThat(latest("reservation", first).get("closedDate").asString()).isEqualTo("2026-11-14");
        JsonNode next = latest("reservation", second);
        assertThat(next.get("status").asString()).isEqualTo("READY");
        assertThat(next.get("copyId").asString()).isEqualTo(dune1.toString());
        assertThat(next.get("holdExpiryDate").asString()).isEqualTo("2026-11-17");
        assertThat(eventsOf(dune1)).contains(
                "HELD: Hold for Zeynep Arslan expired on 14.11.2026; held for Ali Demir until 17.11.2026");

        // nobody else waits: when Ali's hold expires as well, the copy is available (before a command, too)
        setDate("2026-11-20");
        assertApplied(push(addPatron(UUID.randomUUID(), "Somebody Else")));
        assertThat(latest("reservation", second).get("status").asString()).isEqualTo("EXPIRED");
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(eventsOf(dune1)).contains("RELEASED: Hold for Ali Demir expired on 18.11.2026; available again");
    }

    @Test
    void cancellingMovesTheQueueUp() throws Exception { // FR-40, UC-11 3a
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet), lend(UUID.randomUUID(), dune2, elif)));
        UUID z = UUID.randomUUID();
        UUID a = UUID.randomUUID();
        assertApplied(push(reserve(z, dune, zeynep)));
        setDate("2026-11-02");
        assertApplied(push(reserve(a, dune, ali)));

        // Zeynep cancels: Ali is number 1
        assertApplied(push(cmd("CancelReservation", byId(z))));
        assertThat(latest("reservation", z).get("status").asString()).isEqualTo("CANCELLED");
        assertRejected(push(reserve(UUID.randomUUID(), dune, ali)), "RESERVATION_NOT_ALLOWED",
                "Ali Demir has already reserved “Dune” (number 1 in the queue).");
        // cancelling twice changes nothing
        assertApplied(push(cmd("CancelReservation", byId(z))));

        // Ali's copy is held; when he cancels, the copy becomes available
        assertApplied(push(returnCopy(loan)));
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("HELD");
        assertApplied(push(cmd("CancelReservation", byId(a))));
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("AVAILABLE");
        assertThat(eventsOf(dune1)).contains("RELEASED: Hold for Ali Demir cancelled; available again");
    }

    @Test
    void lostCopiesAndReplacementFines() throws Exception { // FR-45, UC-8 1a, UC-9 1b, decision 7, FR-7
        UUID loan = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet), lend(other, dune2, elif)));
        UUID reservation = UUID.randomUUID();
        assertApplied(push(reserve(reservation, dune, zeynep)));
        setDate("2026-11-20"); // late, but a lost copy gets only the replacement fine
        UUID fineId = UUID.randomUUID();
        assertApplied(push(cmd("ReturnCopy",
                "{\"id\":\"%s\",\"lost\":true,\"fine\":{\"id\":\"%s\",\"amount\":30}}".formatted(loan, fineId))));
        JsonNode fine = latest("fine", fineId);
        assertThat(fine.get("kind").asString()).isEqualTo("REPLACEMENT");
        assertThat(fine.get("amount").decimalValue()).isEqualByComparingTo("30");
        assertThat(all("fine")).hasSize(1);
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("LOST");
        assertThat(eventsOf(dune1)).contains(
                "LOST: Lost during the loan to Mehmet Kaya; the loan was closed, replacement fine 30,00 TL");
        // nobody gets a lost copy
        assertThat(latest("reservation", reservation).get("status").asString()).isEqualTo("WAITING");

        // FR-7: the unpaid fine prevents the deactivation
        assertRejected(push(cmd("DeactivatePatron", byId(mehmet))), "NOT_ALLOWED",
                "Mehmet Kaya cannot be deactivated: 1 unpaid fine.");
        String refusal = deactivationDetails(mehmet);
        assertThat(refusal).contains("Replacement of Dune (copy 1): 30,00 TL outstanding");

        // a replacement fine of 0 records the loss without a fine
        assertApplied(push(cmd("ReturnCopy",
                "{\"id\":\"%s\",\"lost\":true,\"fine\":{\"id\":\"%s\",\"amount\":0}}".formatted(other,
                        UUID.randomUUID()))));
        assertThat(all("fine")).hasSize(1);

        // decision 7: the lost copy is found again – Zeynep is waiting, so it is held for her
        assertApplied(push(cmd("MarkCopyFound", byId(dune1))));
        assertThat(latest("copy", dune1).get("status").asString()).isEqualTo("HELD");
        assertThat(latest("reservation", reservation).get("status").asString()).isEqualTo("READY");
        assertThat(eventsOf(dune1)).contains("FOUND: Found again, held for Zeynep Arslan until 23.11.2026");
    }

    @Test
    void deactivationCancelsReservationsAndItemsWithReservationsStay() throws Exception { // FR-6, FR-16
        UUID loan = UUID.randomUUID();
        UUID elifsLoan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet), lend(elifsLoan, dune2, elif)));
        UUID z = UUID.randomUUID();
        UUID a = UUID.randomUUID();
        assertApplied(push(reserve(z, dune, zeynep), reserve(a, dune, ali)));
        assertApplied(push(returnCopy(loan)));
        assertThat(latest("reservation", z).get("status").asString()).isEqualTo("READY");

        // Zeynep is deactivated: her hold goes to Ali
        assertApplied(push(cmd("DeactivatePatron", byId(zeynep))));
        assertThat(latest("reservation", z).get("status").asString()).isEqualTo("CANCELLED");
        assertThat(latest("reservation", a).get("status").asString()).isEqualTo("READY");
        assertRejected(push(reserve(UUID.randomUUID(), dune, zeynep)), "NOT_ALLOWED",
                "Zeynep Arslan is deactivated and cannot reserve.");

        // FR-16, FR-17: an item with a held copy or a waiting patron is not removed
        assertApplied(push(returnCopy(elifsLoan)));
        assertThat(latest("copy", dune2).get("status").asString()).isEqualTo("AVAILABLE");
        assertRejected(push(cmd("RemoveMediaItem", byId(dune))), "NOT_ALLOWED",
                "“Dune” has a copy held for a reservation and cannot be removed.");
        UUID film = UUID.randomUUID();
        UUID filmCopy = UUID.randomUUID();
        UUID filmLoan = UUID.randomUUID();
        assertApplied(push(addBook(film, "Solaris", filmCopy), lend(filmLoan, filmCopy, mehmet),
                reserve(UUID.randomUUID(), film, ali)));
        assertApplied(push(cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":true}".formatted(filmLoan))));
        assertRejected(push(cmd("RemoveMediaItem", byId(film))), "NOT_ALLOWED",
                "“Solaris” has 1 open reservation and cannot be removed.");
    }

    @Test
    void lendingToAWaitingPatronFulfilsTheReservation() throws Exception { // UC-7 step 6
        UUID loan = UUID.randomUUID();
        assertApplied(push(lend(loan, dune1, mehmet), lend(UUID.randomUUID(), dune2, elif)));
        UUID z = UUID.randomUUID();
        UUID a = UUID.randomUUID();
        assertApplied(push(reserve(z, dune, zeynep), reserve(a, dune, ali)));
        // a new copy is bought and lent to Ali directly
        UUID dune3 = UUID.randomUUID();
        assertApplied(push(cmd("AddCopy", "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"condition\":\"NEW\"}"
                .formatted(dune3, dune)), lend(UUID.randomUUID(), dune3, ali)));
        assertThat(latest("reservation", a).get("status").asString()).isEqualTo("FULFILLED");
        // a copy held for Zeynep, who then borrows another copy: the held copy becomes available
        assertApplied(push(returnCopy(loan)));
        assertThat(latest("reservation", z).get("copyId").asString()).isEqualTo(dune1.toString());
    }

    // ------------------------------------------------------------------ helpers

    private static String addBook(UUID item, String title, UUID firstCopy) {
        return cmd("AddMediaItem", """
                {"id":"%s","item":{"kind":"BOOK","title":"%s","authors":["Somebody"]},
                 "firstCopy":{"id":"%s","condition":"GOOD"}}""".formatted(item, title, firstCopy));
    }

    private static String addPatron(UUID id, String name) {
        return cmd("AddPatron", "{\"id\":\"%s\",\"name\":\"%s\",\"phone\":\"0533 444 55 %02d\"}".formatted(id, name,
                Math.abs(id.hashCode() % 100)));
    }

    private static String lend(UUID loan, UUID copy, UUID patron) {
        return cmd("LendCopy", "{\"id\":\"%s\",\"copyId\":\"%s\",\"patronId\":\"%s\"}".formatted(loan, copy, patron));
    }

    private static String returnCopy(UUID loan) {
        return cmd("ReturnCopy", "{\"id\":\"%s\",\"lost\":false}".formatted(loan));
    }

    private static String reserve(UUID id, UUID item, UUID patron) {
        return cmd("ReserveMediaItem",
                "{\"id\":\"%s\",\"mediaItemId\":\"%s\",\"patronId\":\"%s\"}".formatted(id, item, patron));
    }

    private static String pay(UUID fine, UUID payment, String amount) {
        return cmd("RecordPayment",
                "{\"id\":\"%s\",\"paymentId\":\"%s\",\"amount\":%s}".formatted(fine, payment, amount));
    }

    private void setDate(String date) throws Exception {
        mvc.perform(json(post("/api/dev/clock"), "{\"date\":\"" + date + "\"}").cookie(device))
                .andExpect(status().isOk());
    }

    private static String cmd(String type, String payload) {
        return "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"" + type + "\",\"payload\":" + payload + "}";
    }

    private static String byId(UUID id) {
        return "{\"id\":\"" + id + "\"}";
    }

    private JsonNode push(String... commands) throws Exception {
        clock.advance(java.time.Duration.ofMillis(10)); // the copies are numbered in the order they were added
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

    /** What the refusal of a deactivation lists (FR-7). */
    private String deactivationDetails(UUID patron) {
        UUID library = jdbc.sql("SELECT library_id FROM patron WHERE id = :id").param("id", patron).query(UUID.class)
                .single();
        return String.join("; ", patrons.obligationsOf(library, patron).fines());
    }

    private JsonNode changes() throws Exception {
        return json.readTree(mvc.perform(get("/api/sync/pull").param("since", "0").param("limit", "1000").cookie(device))
                .andReturn().getResponse().getContentAsString()).get("changes");
    }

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

    /** The newest version of every row of a type. */
    private List<JsonNode> all(String type) throws Exception {
        java.util.Map<String, JsonNode> rows = new java.util.LinkedHashMap<>();
        for (JsonNode c : changes()) {
            if (c.get("type").asString().equals(type)) {
                rows.put(c.get("id").asString(), c.get("data"));
            }
        }
        return new ArrayList<>(rows.values());
    }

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
