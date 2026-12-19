package com.coastline.plms.application.library;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import org.springframework.stereotype.Component;

/**
 * Sends the library policy to the devices (type "libraryPolicy", id = library id), so that the rules of the
 * library are known offline.
 */
@Component
public class PolicyChangeSource implements ChangeSource {

    private final LibraryRepository libraries;

    public PolicyChangeSource(LibraryRepository libraries) {
        this.libraries = libraries;
    }

    @Override
    public List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit) {
        return libraries.policyChangedSince(libraryId, since, upTo)
                .map(p -> List.of(new EntityChange("libraryPolicy", libraryId, p.version(), false, p.policy())))
                .orElse(List.of());
    }
}
