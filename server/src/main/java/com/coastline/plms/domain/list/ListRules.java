package com.coastline.plms.domain.list;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;

/**
 * Rules for custom lists (FR-55 – FR-58, UC-14). The devices check the same rules (client/src/lists/listRules.ts);
 * both are tested with rules/list-rules.json (NFR-12).
 */
public final class ListRules {

    public static final int MAX_NAME = 100;
    public static final int MAX_DESCRIPTION = 500;
    public static final int MAX_ITEMS = 1000;

    private ListRules() {
    }

    /** FR-55: a name is required; it is trimmed. */
    public static String cleanName(String name) {
        String n = name == null ? "" : name.trim().replaceAll("\\s+", " ");
        if (n.isEmpty()) {
            throw new DomainException(ErrorCode.VALIDATION, "Enter a name for the list.", "For example “Sci-Fi Weekend”.",
                    Map.of("field", "name"));
        }
        if (n.length() > MAX_NAME) {
            throw new DomainException(ErrorCode.VALIDATION,
                    "The name of a list can have at most " + MAX_NAME + " characters.", "Choose a shorter name.",
                    Map.of("field", "name"));
        }
        return n;
    }

    public static String cleanDescription(String description) {
        if (description == null || description.isBlank()) {
            return null;
        }
        String d = description.trim();
        return d.length() > MAX_DESCRIPTION ? d.substring(0, MAX_DESCRIPTION) : d;
    }

    /** Names are compared without regard to upper and lower case and extra spaces. */
    public static String nameKey(String name) {
        return name.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    /** FR-55, UC-14 1a: the name must not be used by another list. */
    public static void checkNameFree(String name, Set<String> otherKeys) {
        if (otherKeys.contains(nameKey(name))) {
            throw new DomainException(ErrorCode.VALIDATION, "A list named “" + name + "” already exists.",
                    "Choose another name.", Map.of("field", "name"));
        }
    }

    /**
     * FR-58: a new manual order. The items in {@code wanted} come first, in that order; items of the list that are
     * missing there (e.g. added on another device meanwhile) keep their place after them. Unknown ids are ignored.
     */
    public static List<UUID> reorder(List<UUID> current, List<UUID> wanted) {
        Set<UUID> result = new LinkedHashSet<>();
        for (UUID id : wanted) {
            if (current.contains(id)) {
                result.add(id);
            }
        }
        result.addAll(current);
        return new ArrayList<>(result);
    }
}
