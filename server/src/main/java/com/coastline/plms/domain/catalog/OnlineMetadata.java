package com.coastline.plms.domain.catalog;

import java.time.LocalDate;

/**
 * Class OnlineMetadata of the analysis model: the descriptive data of a media item that the librarian accepted
 * from Google Books or OMDb (FR-23), shown with a link to the source (FR-26, NFR-28). Fields the librarian did not
 * accept are null.
 *
 * @param averageRating the rating on the scale of the source ({@code ratingScale}: 5 for Google Books, 10 for
 *                      the IMDb rating that OMDb returns)
 */
public record OnlineMetadata(
        MetadataSource source,
        String synopsis,
        String coverImage,
        Double averageRating,
        Integer ratingScale,
        Integer ratingCount,
        String sourceLink,
        LocalDate retrievedOn) {
}
