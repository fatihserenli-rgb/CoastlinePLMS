package com.coastline.plms.application.sync;

import java.time.Instant;
import java.util.UUID;
import java.util.function.LongSupplier;

import com.coastline.plms.application.account.CurrentUser;

/**
 * What a command handler needs: who made the change, when, and where new version numbers come from.
 * Every changed row gets a new version via {@link #nextVersion()}.
 */
public final class CommandContext {

    private final CurrentUser user;
    private final Instant now;
    private final LongSupplier versions;
    private long lastVersion;

    public CommandContext(CurrentUser user, Instant now, LongSupplier versions) {
        this.user = user;
        this.now = now;
        this.versions = versions;
    }

    public CurrentUser user() {
        return user;
    }

    public UUID libraryId() {
        return user.libraryId();
    }

    public Instant now() {
        return now;
    }

    public long nextVersion() {
        lastVersion = versions.getAsLong();
        return lastVersion;
    }

    /** The highest version given out while handling the command (0 if nothing was changed). */
    public long lastVersion() {
        return lastVersion;
    }
}
