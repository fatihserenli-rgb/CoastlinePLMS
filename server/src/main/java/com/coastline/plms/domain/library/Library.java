package com.coastline.plms.domain.library;

import java.time.Instant;
import java.util.UUID;

/** The personal library as a whole. A new account starts with an empty library (FR-70, NFR-25). */
public record Library(UUID id, String name, Instant createdAt) {

    public static Library createFor(String ownerName, Instant now) {
        String first = ownerName.trim().split("\\s+")[0];
        return new Library(UUID.randomUUID(), first + "'s library", now);
    }
}
