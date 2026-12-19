package com.coastline.plms.application.patron;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import org.springframework.stereotype.Component;

/** Changed patrons for the synchronisation (type "patron"). */
@Component
public class PatronChangeSource implements ChangeSource {

    private final PatronRepository patrons;

    public PatronChangeSource(PatronRepository patrons) {
        this.patrons = patrons;
    }

    @Override
    public List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit) {
        return patrons.changedSince(libraryId, since, upTo, limit).stream()
                .map(p -> new EntityChange("patron", p.id(), p.version(), false, PatronView.of(p)))
                .toList();
    }
}
