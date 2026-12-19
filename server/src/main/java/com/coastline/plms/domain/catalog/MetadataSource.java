package com.coastline.plms.domain.catalog;

/** The online services that provide metadata (FR-21, FR-22). */
public enum MetadataSource {
    GOOGLE_BOOKS("Google Books"),
    OMDB("OMDb");

    private final String label;

    MetadataSource(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
