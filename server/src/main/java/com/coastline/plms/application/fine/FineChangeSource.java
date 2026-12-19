package com.coastline.plms.application.fine;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.infrastructure.persistence.FineRepository;
import org.springframework.stereotype.Component;

/** Changed fines for the synchronisation (type "fine"). */
@Component
public class FineChangeSource implements ChangeSource {

    private final FineRepository fines;

    public FineChangeSource(FineRepository fines) {
        this.fines = fines;
    }

    @Override
    public List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit) {
        return fines.changedSince(libraryId, since, upTo, limit).stream()
                .map(f -> new EntityChange("fine", f.id(), f.version(), false, FineView.of(f)))
                .toList();
    }
}
