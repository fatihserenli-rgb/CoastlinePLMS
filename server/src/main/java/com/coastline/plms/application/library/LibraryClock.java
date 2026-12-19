package com.coastline.plms.application.library;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * The time of a library, used by all business rules (loan dates, due dates, overdue loans, later fines and
 * notifications). It is the time of the {@link Clock} bean, moved by the offset of the developer clock of the library
 * (0 unless a developer moved it, see {@link DevClockControl}). Logins, sessions and e-mail links always use the real
 * time.
 */
@Service
public class LibraryClock {

    /** Dates such as "today" are taken in the time zone of the users (dates are shown as DD.MM.YYYY, NFR-4). */
    public static final ZoneId ZONE = ZoneId.of("Europe/Istanbul");

    private final Clock clock;
    private final LibraryRepository libraries;
    private final boolean devTools;

    public LibraryClock(Clock clock, LibraryRepository libraries, @Value("${plms.dev-tools:false}") boolean devTools) {
        this.clock = clock;
        this.libraries = libraries;
        this.devTools = devTools;
    }

    public Instant now(UUID libraryId) {
        return clock.instant().plusSeconds(offsetSeconds(libraryId));
    }

    /** The offset of the developer clock; always 0 when the developer tools are turned off. */
    public long offsetSeconds(UUID libraryId) {
        return devTools ? libraries.clockOffsetSeconds(libraryId) : 0;
    }

    public LocalDate today(UUID libraryId) {
        return LocalDate.ofInstant(now(libraryId), ZONE);
    }
}
