package com.coastline.plms.application.sync;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import tools.jackson.databind.JsonNode;

/**
 * FR-81: finds the fields that a device changed while another device changed them differently.
 * <p>
 * With an edit the device sends the changed fields ({@code changes}) and the values it saw before ({@code before}).
 * A field conflicts when the server now has a value that is neither the one the device saw nor the one it wants: the
 * other device changed it in between. Fields changed on only one device are merged without asking (FR-15). A command
 * without {@code before} (older devices, "keep this device's version") is not checked.
 */
public final class EditConflicts {

    private EditConflicts() {
    }

    /** One field changed on both devices. */
    public record FieldConflict(String field, JsonNode mine, JsonNode theirs) {
    }

    public static List<FieldConflict> find(JsonNode current, JsonNode changes, JsonNode before, Set<String> fields) {
        List<FieldConflict> found = new ArrayList<>();
        if (changes == null || !changes.isObject() || before == null || !before.isObject()) {
            return found;
        }
        Iterator<Map.Entry<String, JsonNode>> it = changes.properties().iterator();
        while (it.hasNext()) {
            Map.Entry<String, JsonNode> e = it.next();
            String field = e.getKey();
            if (!fields.contains(field) || !before.has(field)) {
                continue;
            }
            JsonNode now = current.path(field);
            if (!same(field, now, before.get(field)) && !same(field, now, e.getValue())) {
                found.add(new FieldConflict(field, e.getValue(), now.isMissingNode() ? null : now));
            }
        }
        return found;
    }

    /**
     * Throws a {@link ConflictException} if fields conflict.
     *
     * @param what "The item “Dune”", for the message
     */
    public static void check(String what, JsonNode current, JsonNode changes, JsonNode before, Set<String> fields) {
        List<FieldConflict> found = find(current, changes, before, fields);
        if (found.isEmpty()) {
            return;
        }
        List<Map<String, Object>> list = new ArrayList<>();
        for (FieldConflict f : found) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("field", f.field());
            m.put("mine", f.mine());
            m.put("theirs", f.theirs());
            list.add(m);
        }
        throw new ConflictException(what + " was changed on another device in the meantime.",
                Map.of("kind", "EDIT", "fields", list));
    }

    /** The same value: numbers by value (2 = 2.00), texts without surrounding spaces, e-mail addresses in any case. */
    static boolean same(String field, JsonNode a, JsonNode b) {
        boolean aEmpty = a == null || a.isNull() || a.isMissingNode() || (a.isString() && a.asString().isBlank());
        boolean bEmpty = b == null || b.isNull() || b.isMissingNode() || (b.isString() && b.asString().isBlank());
        if (aEmpty || bEmpty) {
            return aEmpty && bEmpty;
        }
        if (a.isNumber() && b.isNumber()) {
            return a.decimalValue().compareTo(b.decimalValue()) == 0;
        }
        if (a.isNumber() || b.isNumber()) {
            try {
                return new BigDecimal(a.asString().trim()).compareTo(new BigDecimal(b.asString().trim())) == 0;
            } catch (NumberFormatException e) {
                return false;
            }
        }
        if (a.isString() && b.isString()) {
            String x = a.asString().trim();
            String y = b.asString().trim();
            return field.equals("email") ? x.toLowerCase(Locale.ROOT).equals(y.toLowerCase(Locale.ROOT)) : x.equals(y);
        }
        if (a.isArray() && b.isArray()) {
            if (a.size() != b.size()) {
                return false;
            }
            for (int i = 0; i < a.size(); i++) {
                if (!same(field, a.get(i), b.get(i))) {
                    return false;
                }
            }
            return true;
        }
        return a.equals(b);
    }
}
