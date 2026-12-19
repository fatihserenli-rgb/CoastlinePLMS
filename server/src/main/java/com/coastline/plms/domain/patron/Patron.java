package com.coastline.plms.domain.patron;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Class Patron of the analysis model: a person who borrows from the library (FR-4). */
public record Patron(UUID id, UUID libraryId, PatronData data, PatronStatus status, LocalDate registrationDate,
        Instant createdAt, Instant updatedAt, long version) {
}
