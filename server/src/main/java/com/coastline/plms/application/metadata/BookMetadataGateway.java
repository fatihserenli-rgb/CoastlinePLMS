package com.coastline.plms.application.metadata;

import java.time.Instant;
import java.util.List;

/** Interface to the book service, Google Books (FR-21, NFR-19). */
public interface BookMetadataGateway {

    /** Books with the given ISBN (usually one). */
    List<MetadataResult> byIsbn(String isbn, String apiKey, Instant deadline);

    /** Books whose title and/or author match (either may be null, not both). */
    List<MetadataResult> byTitleOrAuthor(String title, String author, String apiKey, Instant deadline);

    /** Throws {@link MetadataServiceException} with KEY_INVALID if Google does not accept the key. */
    void checkKey(String apiKey, Instant deadline);
}
