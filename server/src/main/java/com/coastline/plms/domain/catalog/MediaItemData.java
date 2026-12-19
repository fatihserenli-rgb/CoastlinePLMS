package com.coastline.plms.domain.catalog;

import java.util.List;

/**
 * The descriptive data of a media item that the librarian enters (FR-10, FR-11). Book fields stay empty for a DVD
 * and vice versa. The online metadata is stored with the item (FR-23).
 */
public record MediaItemData(
        MediaKind kind,
        String title,
        String genre,
        String language,
        Integer year,
        List<String> tags,
        String notes,
        Integer lowStockThreshold,
        // Book
        String isbn,
        List<String> authors,
        String publisher,
        Integer pageCount,
        // DVD
        String director,
        String studio,
        Integer runtimeMinutes,
        String discFormat,
        // accepted online metadata (FR-23), null if none
        OnlineMetadata onlineMetadata,
        // the librarian's own rating, 1 - 5 stars or null (FR-58, FR-63; step 11)
        Integer personalRating) {

    public MediaItemData {
        tags = tags == null ? List.of() : List.copyOf(tags);
        authors = authors == null ? List.of() : List.copyOf(authors);
    }
}
