package com.coastline.plms.application.sync;

import java.util.Map;
import java.util.UUID;

/**
 * Answer for one command: APPLIED, REJECTED with the cause and a possible next step (NFR-2), or CONFLICT with both
 * versions in {@code details} (FR-81).
 */
public record CommandResult(UUID commandId, String status, String code, String message, String hint,
        Map<String, Object> details) {

    public static CommandResult applied(UUID id) {
        return new CommandResult(id, "APPLIED", null, null, null, null);
    }

    public static CommandResult rejected(UUID id, String code, String message, String hint) {
        return new CommandResult(id, "REJECTED", code, message, hint, null);
    }

    public static CommandResult conflict(UUID id, String message, String hint, Map<String, Object> details) {
        return new CommandResult(id, "CONFLICT", "CONFLICT", message, hint, details);
    }
}
