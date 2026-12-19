package com.coastline.plms.application.metadata;

import java.time.Instant;
import java.util.List;

/** Interface to the film service, OMDb (FR-22, NFR-20). */
public interface FilmMetadataGateway {

    /** Up to five films or series whose title matches, optionally of the given year. */
    List<MetadataResult> byTitle(String title, Integer year, String apiKey, Instant deadline);

    /** Throws {@link MetadataServiceException} with KEY_INVALID if OMDb does not accept the key. */
    void checkKey(String apiKey, Instant deadline);
}
