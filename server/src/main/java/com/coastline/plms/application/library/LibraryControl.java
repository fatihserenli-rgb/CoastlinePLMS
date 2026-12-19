package com.coastline.plms.application.library;

import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.EditConflicts;
import com.coastline.plms.domain.library.PolicyRules;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import com.coastline.plms.domain.library.Library;
import com.coastline.plms.domain.library.LibraryPolicy;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reads the library and its policy, and changes the policy (control object PolicyControl of the analysis model,
 * UC-18 Configure Library Policy, FR-65, NFR-11).
 */
@Service
public class LibraryControl {

    private static final Set<String> POLICY_FIELDS = Set.of("loanPeriodDays", "maxRenewals", "borrowingLimit",
            "dailyFineRate", "gracePeriodDays", "maxFinePerLoan", "blockingThreshold", "holdPeriodDays",
            "reminderDays", "readingReminderDays");

    private final LibraryRepository libraries;
    private final ObjectMapper json;

    public LibraryControl(LibraryRepository libraries, ObjectMapper json) {
        this.libraries = libraries;
        this.json = json;
    }

    /**
     * UC-18: applies the changed values. They apply to loans, reservations and fines created afterwards (FR-65):
     * existing loans keep the values they were created with (step 7).
     */
    public void updatePolicy(CommandContext ctx, JsonNode changes) {
        updatePolicy(ctx, changes, null);
    }

    /** FR-81: {@code before} = the values the device saw; a value changed differently on another device conflicts. */
    public void updatePolicy(CommandContext ctx, JsonNode changes, JsonNode before) {
        LibraryPolicy current = libraries.findPolicy(ctx.libraryId()).orElseThrow();
        ObjectNode merged = (ObjectNode) json.valueToTree(current);
        EditConflicts.check("The library policy", merged, changes, before, POLICY_FIELDS);
        if (changes != null && changes.isObject()) {
            Iterator<Map.Entry<String, JsonNode>> it = changes.properties().iterator();
            while (it.hasNext()) {
                Map.Entry<String, JsonNode> e = it.next();
                if (POLICY_FIELDS.contains(e.getKey())) {
                    merged.set(e.getKey(), e.getValue());
                }
            }
        }
        LibraryPolicy next = json.treeToValue(merged, LibraryPolicy.class);
        PolicyRules.check(next);
        libraries.updatePolicy(ctx.libraryId(), next, ctx.nextVersion(), ctx.now());
    }

    @Transactional(readOnly = true)
    public LibraryOverview overview(UUID libraryId) {
        Library library = libraries.findById(libraryId).orElseThrow();
        LibraryPolicy policy = libraries.findPolicy(libraryId).orElseThrow();
        return new LibraryOverview(library, policy);
    }

    public record LibraryOverview(Library library, LibraryPolicy policy) {
    }
}
