package com.coastline.plms.application.metadata;

import java.util.List;

import com.coastline.plms.domain.catalog.MetadataSource;

/**
 * One result of an online service, shown to the librarian for review before anything is stored (FR-21 – FR-23).
 * Values the service does not know are null.
 */
public record MetadataResult(
        MetadataSource source,
        String title,
        // book (FR-21)
        List<String> authors,
        String publisher,
        Integer pageCount,
        String isbn,
        // DVD (FR-22)
        String director,
        String studio,
        Integer runtimeMinutes,
        // both
        Integer year,
        String genre,
        String language,
        String synopsis,
        String coverImage,
        Double averageRating,
        Integer ratingScale,
        Integer ratingCount,
        String sourceLink) {

    public MetadataResult {
        authors = authors == null ? List.of() : List.copyOf(authors);
    }
}
