package com.coastline.plms.application.sync;

import java.util.List;
import java.util.UUID;

/**
 * Provides the changed rows of one kind of library data. Each module (catalog, patrons, loans, …) contributes one
 * source; SyncControl merges them, so the sync protocol does not change when a module is added.
 */
public interface ChangeSource {

    /** Rows with {@code since < version <= upTo}, ordered by version, at most {@code limit}. */
    List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit);
}
