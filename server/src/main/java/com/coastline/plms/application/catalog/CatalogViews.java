package com.coastline.plms.application.catalog;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.domain.catalog.Condition;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyEvent;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.catalog.MediaKind;
import com.coastline.plms.domain.catalog.OnlineMetadata;

/** The form in which media items and copies are sent to the devices. */
public final class CatalogViews {

    private CatalogViews() {
    }

    public record MediaItemView(UUID id, MediaKind kind, String title, String genre, String language, Integer year,
            List<String> tags, String notes, int lowStockThreshold, String isbn, List<String> authors,
            String publisher, Integer pageCount, String director, String studio, Integer runtimeMinutes,
            String discFormat, OnlineMetadata onlineMetadata, Integer personalRating, Instant createdAt,
            Instant updatedAt, long version) {

        public static MediaItemView of(MediaItem m) {
            MediaItemData d = m.data();
            return new MediaItemView(m.id(), d.kind(), d.title(), d.genre(), d.language(), d.year(), d.tags(),
                    d.notes(), d.lowStockThreshold() == null ? 0 : d.lowStockThreshold(), d.isbn(), d.authors(),
                    d.publisher(), d.pageCount(), d.director(), d.studio(), d.runtimeMinutes(), d.discFormat(),
                    d.onlineMetadata(), d.personalRating(), m.createdAt(), m.updatedAt(), m.version());
        }
    }

    public record CopyEventView(UUID id, UUID copyId, CopyEvent.Kind kind, String description, Instant occurredAt) {

        public static CopyEventView of(CopyEvent e) {
            return new CopyEventView(e.id(), e.copyId(), e.kind(), e.description(), e.occurredAt());
        }
    }

    public record CopyView(UUID id, UUID mediaItemId, String shelfLocation, Condition condition, CopyStatus status,
            LocalDate acquisitionDate, Instant createdAt, Instant updatedAt, long version) {

        public static CopyView of(Copy c) {
            return new CopyView(c.id(), c.mediaItemId(), c.data().shelfLocation(), c.data().condition(), c.status(),
                    c.data().acquisitionDate(), c.createdAt(), c.updatedAt(), c.version());
        }
    }
}
