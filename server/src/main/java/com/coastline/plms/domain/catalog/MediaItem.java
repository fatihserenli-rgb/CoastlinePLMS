package com.coastline.plms.domain.catalog;

import java.time.Instant;
import java.util.UUID;

/**
 * A title in the catalog, independent of its physical copies (class MediaItem with the kinds Book and DVD).
 * {@code version} is the synchronisation version of the last change.
 */
public record MediaItem(UUID id, UUID libraryId, MediaItemData data, Instant createdAt, Instant updatedAt,
        Instant deletedAt, long version) {

    public boolean isDeleted() {
        return deletedAt != null;
    }
}
