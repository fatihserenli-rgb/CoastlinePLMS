package com.coastline.plms.application.library;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import org.springframework.stereotype.Component;

/**
 * Sends the offset of the developer clock to the devices (type "libraryClock", id = library id), so that they compute
 * "today" like the server – also offline.
 */
@Component
public class ClockChangeSource implements ChangeSource {

    private final LibraryRepository libraries;
    private final LibraryClock clock;

    public ClockChangeSource(LibraryRepository libraries, LibraryClock clock) {
        this.libraries = libraries;
        this.clock = clock;
    }

    @Override
    public List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit) {
        return libraries.clockChangedSince(libraryId, since, upTo)
                .map(c -> List.of(new EntityChange("libraryClock", libraryId, c.version(), false,
                        Map.of("offsetSeconds", clock.offsetSeconds(libraryId)))))
                .orElse(List.of());
    }
}
