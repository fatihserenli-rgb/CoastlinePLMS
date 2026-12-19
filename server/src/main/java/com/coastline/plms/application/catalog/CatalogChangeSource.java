package com.coastline.plms.application.catalog;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogViews.CopyEventView;
import com.coastline.plms.application.catalog.CatalogViews.CopyView;
import com.coastline.plms.application.catalog.CatalogViews.MediaItemView;
import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import org.springframework.stereotype.Component;

/** Changed media items, copies and copy history entries for the synchronisation (UC-23). */
@Component
public class CatalogChangeSource implements ChangeSource {

    private final CatalogRepository catalog;

    public CatalogChangeSource(CatalogRepository catalog) {
        this.catalog = catalog;
    }

    @Override
    public List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit) {
        List<EntityChange> out = new ArrayList<>();
        catalog.itemsChangedSince(libraryId, since, upTo, limit).forEach(m -> out.add(
                new EntityChange("mediaItem", m.id(), m.version(), m.isDeleted(), MediaItemView.of(m))));
        catalog.copiesChangedSince(libraryId, since, upTo, limit).forEach(c -> out.add(
                new EntityChange("copy", c.id(), c.version(), c.isDeleted(), CopyView.of(c))));
        catalog.eventsChangedSince(libraryId, since, upTo, limit).forEach(e -> out.add(
                new EntityChange("copyEvent", e.id(), e.version(), false, CopyEventView.of(e))));
        out.sort(Comparator.comparingLong(EntityChange::version));
        // Several tables, each limited: only what is certainly complete may be returned (see SyncControl.pull).
        return out.size() > limit ? out.subList(0, limit) : out;
    }
}
