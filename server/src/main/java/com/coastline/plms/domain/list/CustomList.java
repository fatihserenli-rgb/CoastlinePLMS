package com.coastline.plms.domain.list;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Class CustomList of the analysis model: a named, ordered list of media items created by the librarian (FR-55 –
 * FR-58). The entries are in the manual order; {@link #sortOrder()} tells how the list is shown.
 */
public record CustomList(UUID id, UUID libraryId, String name, String description, ListSort sortOrder,
        LocalDate createdOn, List<Entry> entries, Instant createdAt, Instant updatedAt, Instant deletedAt,
        long version) {

    public CustomList {
        entries = List.copyOf(entries);
    }

    /** One media item in the list, with the time it was added (FR-58: sorting by date added). */
    public record Entry(UUID mediaItemId, Instant addedAt) {
    }

    public boolean isDeleted() {
        return deletedAt != null;
    }

    public boolean contains(UUID mediaItemId) {
        return entries.stream().anyMatch(e -> e.mediaItemId().equals(mediaItemId));
    }
}
