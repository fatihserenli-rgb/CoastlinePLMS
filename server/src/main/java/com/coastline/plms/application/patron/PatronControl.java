package com.coastline.plms.application.patron;

import java.time.LocalDate;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.reservation.ReservationControl;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.EditConflicts;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.patron.OpenObligations;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.patron.PatronData;
import com.coastline.plms.domain.patron.PatronRules;
import com.coastline.plms.domain.patron.PatronStatus;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Control object PatronControl of the analysis model (UC-2 Manage Patron Accounts; FR-4 – FR-7). Called by the
 * command handlers inside the transaction of SyncControl.
 */
@Service
public class PatronControl {

    private static final Set<String> FIELDS = Set.of("name", "email", "phone");

    private final PatronRepository patrons;
    private final List<ObligationSource> obligations;
    private final ReservationControl reservations;
    private final ObjectMapper json;

    private final com.coastline.plms.infrastructure.persistence.LibraryRepository libraries;

    public PatronControl(PatronRepository patrons, List<ObligationSource> obligations,
            ReservationControl reservations, ObjectMapper json,
            com.coastline.plms.infrastructure.persistence.LibraryRepository libraries) {
        this.libraries = libraries;
        this.patrons = patrons;
        this.obligations = obligations;
        this.reservations = reservations;
        this.json = json;
    }

    /** FR-4: a new patron is Active. */
    public void addPatron(CommandContext ctx, UUID id, PatronData data) {
        if (patrons.find(ctx.libraryId(), id).isPresent()) {
            return; // the device sent it twice
        }
        PatronData clean = PatronRules.clean(data);
        checkEmailFree(ctx, id, clean);
        LocalDate today = LocalDate.ofInstant(ctx.now(), CatalogControl.ZONE);
        patrons.insert(new Patron(id, ctx.libraryId(), clean, PatronStatus.ACTIVE, today, ctx.now(), ctx.now(),
                ctx.nextVersion()));
    }

    /** FR-5: only the changed fields; the loan history is not touched. */
    public void updatePatron(CommandContext ctx, UUID id, JsonNode changes) {
        updatePatron(ctx, id, changes, null);
    }

    /** FR-81: {@code before} = the values the device saw; a field changed differently on another device conflicts. */
    public void updatePatron(CommandContext ctx, UUID id, JsonNode changes, JsonNode before) {
        Patron p = require(ctx, id);
        ObjectNode merged = (ObjectNode) json.valueToTree(p.data());
        EditConflicts.check("The patron " + p.data().name(), merged, changes, before, FIELDS);
        if (changes != null && changes.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> it = changes.properties().iterator();
            while (it.hasNext()) {
                Map.Entry<String, JsonNode> e = it.next();
                if (FIELDS.contains(e.getKey())) {
                    merged.set(e.getKey(), e.getValue());
                }
            }
        }
        PatronData clean = PatronRules.clean(json.treeToValue(merged, PatronData.class));
        checkEmailFree(ctx, id, clean);
        patrons.update(new Patron(id, ctx.libraryId(), clean, p.status(), p.registrationDate(), p.createdAt(),
                ctx.now(), ctx.nextVersion()));
    }

    /**
     * FR-6, FR-7. A deactivated patron cannot borrow, so their open reservations are cancelled; a copy held for them
     * goes to the next patron in the queue (step 8).
     */
    public void deactivatePatron(CommandContext ctx, UUID id) {
        Patron p = require(ctx, id);
        if (p.status() == PatronStatus.DEACTIVATED) {
            return;
        }
        PatronRules.checkCanDeactivate(p, obligationsOf(ctx.libraryId(), id));
        setStatus(ctx, p, PatronStatus.DEACTIVATED);
        reservations.cancelAllOf(ctx, id);
    }

    /**
     * NFR-26 (KVKK): deletes the personal data of a patron who no longer borrows: name, e-mail address and phone are
     * removed, the patron is deactivated and open reservations are cancelled. The loans stay for the history (and the
     * reports) without the person; texts that name the patron are changed.
     */
    public void erasePersonalData(CommandContext ctx, UUID id) {
        Patron p = require(ctx, id);
        if (PatronRules.isErased(p)) {
            return;
        }
        PatronRules.checkCanErase(p, obligationsOf(ctx.libraryId(), id));
        if (p.status() == PatronStatus.ACTIVE) {
            reservations.cancelAllOf(ctx, id);
        }
        patrons.scrubName(ctx.libraryId(), id, p.data().name(), PatronRules.ERASED_IN_TEXT);
        libraries.deletePatronLogins(ctx.libraryId(), id); // FR-8: the login of the patron goes too
        // first marked: an erased patron needs no contact (constraint patron_contact)
        patrons.markErased(ctx.libraryId(), id, java.time.LocalDate.ofInstant(ctx.now(),
                com.coastline.plms.application.library.LibraryClock.ZONE));
        patrons.update(new Patron(id, ctx.libraryId(), new PatronData(PatronRules.ERASED_NAME, null, null),
                PatronStatus.DEACTIVATED, p.registrationDate(), p.createdAt(), ctx.now(), ctx.nextVersion()));
    }

    /** A deactivated patron can be made Active again (roadmap decision 12). */
    public void reactivatePatron(CommandContext ctx, UUID id) {
        Patron p = require(ctx, id);
        if (p.status() == PatronStatus.ACTIVE) {
            return;
        }
        setStatus(ctx, p, PatronStatus.ACTIVE);
    }

    public OpenObligations obligationsOf(UUID libraryId, UUID patronId) {
        OpenObligations all = OpenObligations.NONE;
        for (ObligationSource s : obligations) {
            all = all.plus(s.obligationsOf(libraryId, patronId));
        }
        return all;
    }

    private void setStatus(CommandContext ctx, Patron p, PatronStatus status) {
        patrons.update(new Patron(p.id(), p.libraryId(), p.data(), status, p.registrationDate(), p.createdAt(),
                ctx.now(), ctx.nextVersion()));
    }

    /** The e-mail address will be the login of the patron (step 15): one patron per address. */
    private void checkEmailFree(CommandContext ctx, UUID id, PatronData d) {
        if (d.email() == null) {
            return;
        }
        patrons.findByEmail(ctx.libraryId(), d.email()).filter(other -> !other.id().equals(id)).ifPresent(other -> {
            throw new DomainException(ErrorCode.VALIDATION,
                    "Another patron (" + other.data().name() + ") already uses the e-mail address " + d.email() + ".",
                    "Check whether it is the same person, or enter a different address.", Map.of("field", "email"));
        });
    }

    private Patron require(CommandContext ctx, UUID id) {
        return patrons.find(ctx.libraryId(), id).orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND,
                "The patron does not exist.", "Reload the patron list."));
    }
}
