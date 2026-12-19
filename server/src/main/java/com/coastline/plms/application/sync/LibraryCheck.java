package com.coastline.plms.application.sync;

import java.time.LocalDate;
import java.util.UUID;

/**
 * A change of the library that is not caused by a command but by the passing of time, e.g. a hold that has expired
 * (FR-39). {@link SyncControl#runChecks} runs the checks before the commands and the downloads of a library (step 8);
 * step 9 runs them every hour as well (FR-49).
 */
public interface LibraryCheck {

    /** Whether the check has something to do (read only, without a lock). */
    boolean due(UUID libraryId, LocalDate today);

    /** Makes the changes; called in a transaction with the library locked. */
    void run(CommandContext ctx);
}
