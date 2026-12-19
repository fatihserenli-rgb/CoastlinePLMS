package com.coastline.plms.domain.catalog;

import java.time.Instant;
import java.util.UUID;

/** One entry of the history of a copy (FR-34, FR-35). */
public record CopyEvent(UUID id, UUID libraryId, UUID copyId, Kind kind, String description, Instant occurredAt,
        long version) {

    public enum Kind {
        ADDED,
        CHANGED,
        LOST,
        FOUND,
        REMOVED,
        LENT,
        RETURNED,
        RENEWED,
        /** held for the first patron of the reservation queue (FR-38) */
        HELD,
        /** a hold ended (cancelled or expired) and nobody else is waiting: Available again (FR-39, FR-40) */
        RELEASED
    }
}
