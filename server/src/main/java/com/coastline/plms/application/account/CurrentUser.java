package com.coastline.plms.application.account;

import java.util.UUID;

/**
 * The logged-in user of a request, with the library and the device session they use. {@code role}: LIBRARIAN, or
 * PATRON (FR-8) – then {@code patronId} is the only patron whose data the user may see (NFR-33).
 */
public record CurrentUser(UUID userId, UUID libraryId, UUID sessionId, String name, String email,
        String deviceName, String role, UUID patronId) {

    public static final String LIBRARIAN = "LIBRARIAN";
    public static final String PATRON = "PATRON";

    public CurrentUser(UUID userId, UUID libraryId, UUID sessionId, String name, String email, String deviceName) {
        this(userId, libraryId, sessionId, name, email, deviceName, LIBRARIAN, null);
    }

    public boolean isPatron() {
        return PATRON.equals(role);
    }
}
