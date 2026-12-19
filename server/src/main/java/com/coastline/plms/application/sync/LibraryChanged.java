package com.coastline.plms.application.sync;

import java.util.UUID;

/**
 * Event published after a change of library data has been committed. Observers (the live update stream to the
 * devices) react to it; the publisher does not know them (Observer pattern).
 */
public record LibraryChanged(UUID libraryId, long version) {
}
