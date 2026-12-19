package com.coastline.plms.application.library;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import com.coastline.plms.application.sync.LibraryChanged;
import com.coastline.plms.application.sync.SyncControl;
import org.springframework.beans.factory.ObjectProvider;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.SyncRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Developer clock (roadmap step 7): moves the date of one library forward or back, so that due dates, overdue loans,
 * renewals and later fines and notifications can be tried without waiting (e.g. scenario lateReturnWithFine:
 * 1 November → 16 November → 19 November). Only available when the developer tools are turned on
 * ({@code plms.dev-tools}, set by {@code pnpm dev}); otherwise the library always has the real time.
 * <p>
 * The offset belongs to one library, so that tests and users working at the same time do not disturb each other. It
 * is synchronised to the devices like library data (type "libraryClock").
 */
@Service
public class DevClockControl {

    static final long DAY = 86_400;
    static final long MAX_DAYS = 3_660;

    private final boolean enabled;
    private final Clock clock;
    private final LibraryRepository libraries;
    private final SyncRepository sync;
    private final TransactionTemplate tx;
    private final ApplicationEventPublisher events;
    private final ObjectProvider<SyncControl> checks;

    public DevClockControl(@Value("${plms.dev-tools:false}") boolean enabled, Clock clock,
            LibraryRepository libraries, SyncRepository sync, PlatformTransactionManager txManager,
            ApplicationEventPublisher events, ObjectProvider<SyncControl> checks) {
        this.enabled = enabled;
        this.clock = clock;
        this.libraries = libraries;
        this.sync = sync;
        this.tx = new TransactionTemplate(txManager);
        this.events = events;
        this.checks = checks;
    }

    public record ClockState(boolean enabled, long offsetSeconds, long offsetDays, LocalDate today, Instant now) {
    }

    public boolean enabled() {
        return enabled;
    }

    public ClockState state(UUID libraryId) {
        long offset = enabled ? libraries.clockOffsetSeconds(libraryId) : 0;
        Instant now = clock.instant().plusSeconds(offset);
        return new ClockState(enabled, offset, Math.floorDiv(offset, DAY), LocalDate.ofInstant(now, LibraryClock.ZONE),
                now);
    }

    /** Moves the date of the library by {@code days} (negative: back). */
    public ClockState moveBy(UUID libraryId, long days) {
        return set(libraryId, libraries.clockOffsetSeconds(libraryId) + days * DAY);
    }

    /** Sets the date of the library to {@code date}; the time of day stays the real one. */
    public ClockState setDate(UUID libraryId, LocalDate date) {
        LocalDate realToday = LocalDate.ofInstant(clock.instant(), LibraryClock.ZONE);
        return set(libraryId, ChronoUnit.DAYS.between(realToday, date) * DAY);
    }

    /** Back to the real time. */
    public ClockState reset(UUID libraryId) {
        return set(libraryId, 0);
    }

    private ClockState set(UUID libraryId, long offsetSeconds) {
        if (!enabled) {
            throw new DomainException(ErrorCode.FORBIDDEN, "The developer tools are turned off on this server.",
                    "Start the system with \"pnpm dev\"; it turns them on (PLMS_DEV_TOOLS=true).");
        }
        if (Math.abs(offsetSeconds) > MAX_DAYS * DAY) {
            throw new DomainException(ErrorCode.VALIDATION,
                    "The developer clock can be moved at most " + MAX_DAYS + " days from today.",
                    "Choose a nearer date, or reset the clock.");
        }
        tx.executeWithoutResult(status -> {
            sync.lockLibrary(libraryId);
            long version = sync.nextVersion();
            libraries.setClockOffset(libraryId, offsetSeconds, version);
            sync.setLibraryVersion(libraryId, version);
            // the other devices of the library take over the new date (live update, FR-78)
            events.publishEvent(new LibraryChanged(libraryId, version));
        });
        // step 9: what the new date brings (due soon, overdue, expired holds) is checked at once (UC-16)
        SyncControl sync = checks.getIfAvailable();
        if (sync != null) {
            sync.runChecks(libraryId);
        }
        return state(libraryId);
    }
}
