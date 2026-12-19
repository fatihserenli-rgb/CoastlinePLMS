package com.coastline.plms.domain.catalog;

import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;

/**
 * Rules for the data of media items and copies (FR-10, FR-11, FR-12). Each method returns the cleaned data
 * (trimmed texts, normalised ISBN, fields of the other kind removed) or throws a {@link DomainException}.
 * The client checks the same rules before saving (client/src/catalog/rules.ts).
 */
public final class CatalogRules {

    public static final int MIN_YEAR = 1000;
    public static final int MAX_YEAR = 2100;
    public static final List<String> DISC_FORMATS = List.of("DVD", "Blu-ray", "4K Blu-ray", "Other");

    private CatalogRules() {
    }

    public static MediaItemData clean(MediaItemData d) {
        if (d.kind() == null) {
            throw invalid("kind", "The kind of the item (book or DVD) is missing.");
        }
        String title = text(d.title(), 300);
        if (title == null) {
            throw invalid("title", "The title is missing.");
        }
        Integer year = d.year();
        if (year != null && (year < MIN_YEAR || year > MAX_YEAR)) {
            throw invalid("year", "The year must be between " + MIN_YEAR + " and " + MAX_YEAR + ".");
        }
        int threshold = d.lowStockThreshold() == null ? 0 : d.lowStockThreshold();
        if (threshold < 0) {
            throw invalid("lowStockThreshold", "The low-stock threshold cannot be negative.");
        }
        Integer rating = d.personalRating();
        if (rating != null && (rating < 1 || rating > 5)) {
            throw invalid("personalRating", "The personal rating must be between 1 and 5 stars.");
        }
        List<String> tags = list(d.tags(), 50);
        String genre = text(d.genre(), 100);
        String language = text(d.language(), 50);
        String notes = text(d.notes(), 5000);

        if (d.kind() == MediaKind.BOOK) {
            List<String> authors = list(d.authors(), 200);
            if (authors.isEmpty()) {
                throw invalid("authors", "A book needs at least one author.");
            }
            String isbn = null;
            if (d.isbn() != null && !d.isbn().isBlank()) {
                isbn = Isbn.normalize(d.isbn())
                        .orElseThrow(() -> invalid("isbn", "\"" + d.isbn().trim() + "\" is not a valid ISBN."));
            }
            positive("pageCount", d.pageCount(), "The page count");
            return new MediaItemData(MediaKind.BOOK, title, genre, language, year, tags, notes, threshold, isbn,
                    authors, text(d.publisher(), 200), d.pageCount(), null, null, null, null,
                    clean(MediaKind.BOOK, d.onlineMetadata()), rating);
        }

        positive("runtimeMinutes", d.runtimeMinutes(), "The runtime");
        String format = text(d.discFormat(), 20);
        if (format != null && !DISC_FORMATS.contains(format)) {
            throw invalid("discFormat", "The disc format must be one of " + String.join(", ", DISC_FORMATS) + ".");
        }
        return new MediaItemData(MediaKind.DVD, title, genre, language, year, tags, notes, threshold, null, List.of(),
                null, null, text(d.director(), 200), text(d.studio(), 200), d.runtimeMinutes(), format,
                clean(MediaKind.DVD, d.onlineMetadata()), rating);
    }

    /**
     * FR-23, FR-26: online metadata comes from Google Books for a book and from OMDb for a DVD. Links must be https
     * addresses, because they are shown as images and links on every device. Metadata without synopsis, cover and
     * rating is dropped.
     */
    static OnlineMetadata clean(MediaKind kind, OnlineMetadata m) {
        if (m == null) {
            return null;
        }
        MetadataSource expected = kind == MediaKind.BOOK ? MetadataSource.GOOGLE_BOOKS : MetadataSource.OMDB;
        if (m.source() != expected) {
            throw invalid("onlineMetadata", "Online metadata of a " + (kind == MediaKind.BOOK ? "book" : "DVD")
                    + " must come from " + expected.label() + ".");
        }
        String synopsis = text(m.synopsis(), 10000);
        String cover = link("coverImage", m.coverImage());
        String sourceLink = link("sourceLink", m.sourceLink());
        Double rating = m.averageRating();
        Integer scale = null;
        Integer count = null;
        if (rating != null) {
            scale = m.ratingScale() == null ? (kind == MediaKind.BOOK ? 5 : 10) : m.ratingScale();
            if (scale != 5 && scale != 10) {
                throw invalid("onlineMetadata", "The rating scale must be 5 or 10.");
            }
            if (rating < 0 || rating > scale) {
                throw invalid("onlineMetadata", "The rating must be between 0 and " + scale + ".");
            }
            count = m.ratingCount() != null && m.ratingCount() >= 0 ? m.ratingCount() : null;
        }
        if (synopsis == null && cover == null && rating == null) {
            return null;
        }
        return new OnlineMetadata(m.source(), synopsis, cover, rating, scale, count, sourceLink, m.retrievedOn());
    }

    private static String link(String field, String value) {
        String v = text(value, 1000);
        if (v == null) {
            return null;
        }
        if (!v.startsWith("https://") || v.chars().anyMatch(c -> c <= ' ' || c == '"' || c == '<' || c == '>')) {
            throw invalid("onlineMetadata", "The " + (field.equals("coverImage") ? "cover image" : "source link")
                    + " must be an https address.");
        }
        return v;
    }

    public static CopyData clean(CopyData d, LocalDate today) {
        if (d.condition() == null) {
            throw invalid("condition", "The condition of the copy is missing.");
        }
        if (d.acquisitionDate() != null && d.acquisitionDate().isAfter(today)) {
            throw invalid("acquisitionDate", "The acquisition date cannot be in the future.");
        }
        return new CopyData(text(d.shelfLocation(), 50), d.condition(), d.acquisitionDate());
    }

    private static String text(String s, int max) {
        if (s == null || s.isBlank()) {
            return null;
        }
        String t = s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static List<String> list(List<String> values, int maxLength) {
        LinkedHashSet<String> out = new LinkedHashSet<>();
        for (String v : values) {
            String t = text(v, maxLength);
            if (t != null) {
                out.add(t);
            }
        }
        return List.copyOf(out);
    }

    private static void positive(String field, Integer value, String what) {
        if (value != null && value <= 0) {
            throw invalid(field, what + " must be greater than zero.");
        }
    }

    private static DomainException invalid(String field, String message) {
        return new DomainException(ErrorCode.VALIDATION, message, "Correct the entry and save again.",
                Map.of("field", field));
    }
}
