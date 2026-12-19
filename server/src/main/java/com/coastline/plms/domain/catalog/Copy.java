package com.coastline.plms.domain.catalog;

import java.time.Instant;
import java.util.UUID;

/** One physical exemplar of a media item (class Copy). Loans always refer to a copy. */
public record Copy(UUID id, UUID libraryId, UUID mediaItemId, CopyData data, CopyStatus status, Instant createdAt,
        Instant updatedAt, Instant deletedAt, long version) {

    public boolean isDeleted() {
        return deletedAt != null;
    }
}
