package com.coastline.plms.domain.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.List;

import com.coastline.plms.domain.DomainException;
import org.junit.jupiter.api.Test;

class CatalogRulesTest {

    private static MediaItemData book(String title, List<String> authors, String isbn) {
        return new MediaItemData(MediaKind.BOOK, title, null, null, null, null, null, null, isbn, authors, null, null,
                null, null, null, null, null, null);
    }

    private static MediaItemData dvd(String title) {
        return new MediaItemData(MediaKind.DVD, title, null, null, null, null, null, null, "9780441013593",
                List.of("ignored"), null, null, "Denis Villeneuve", null, 164, "Blu-ray", null, null);
    }

    @Test
    void isbnsAreNormalisedAndChecked() {
        assertThat(Isbn.normalize("978-0-441-01359-3")).contains("9780441013593"); // Dune
        assertThat(Isbn.normalize("0 441 01359 7")).contains("0441013597");
        assertThat(Isbn.normalize("0-8044-2957-x")).contains("080442957X");
        assertThat(Isbn.normalize("9780441013594")).isEmpty(); // wrong check digit
        assertThat(Isbn.normalize("12345")).isEmpty();
    }

    @Test
    void aBookNeedsATitleAndAtLeastOneAuthor() { // FR-10
        assertThatThrownBy(() -> CatalogRules.clean(book("  ", List.of("Frank Herbert"), null)))
                .isInstanceOf(DomainException.class).hasMessageContaining("title");
        assertThatThrownBy(() -> CatalogRules.clean(book("Dune", List.of(" "), null)))
                .isInstanceOf(DomainException.class).hasMessageContaining("author");
        MediaItemData ok = CatalogRules.clean(book(" Dune ", List.of("Frank Herbert", "Frank Herbert"), "978-0441013593"));
        assertThat(ok.title()).isEqualTo("Dune");
        assertThat(ok.authors()).containsExactly("Frank Herbert");
        assertThat(ok.isbn()).isEqualTo("9780441013593");
    }

    @Test
    void anInvalidIsbnIsRefused() {
        assertThatThrownBy(() -> CatalogRules.clean(book("Dune", List.of("Frank Herbert"), "978-0441013594")))
                .isInstanceOf(DomainException.class).hasMessageContaining("not a valid ISBN");
    }

    @Test
    void aDvdNeedsOnlyATitleAndDropsBookFields() { // FR-11
        MediaItemData d = CatalogRules.clean(dvd("Blade Runner 2049"));
        assertThat(d.isbn()).isNull();
        assertThat(d.authors()).isEmpty();
        assertThat(d.director()).isEqualTo("Denis Villeneuve");
        assertThat(d.runtimeMinutes()).isEqualTo(164);
    }

    @Test
    void numbersMustBePositiveAndYearsPlausible() {
        assertThatThrownBy(() -> CatalogRules.clean(new MediaItemData(MediaKind.BOOK, "X", null, null, 99999, null,
                null, null, null, List.of("A"), null, null, null, null, null, null, null, null)))
                .isInstanceOf(DomainException.class).hasMessageContaining("year");
        assertThatThrownBy(() -> CatalogRules.clean(new MediaItemData(MediaKind.BOOK, "X", null, null, null, null,
                null, null, null, List.of("A"), null, 0, null, null, null, null, null, null)))
                .isInstanceOf(DomainException.class).hasMessageContaining("page count");
    }

    @Test
    void aCopyNeedsAConditionAndNoFutureAcquisitionDate() { // FR-12
        LocalDate today = LocalDate.of(2026, 11, 1);
        assertThatThrownBy(() -> CatalogRules.clean(new CopyData("A3", null, null), today))
                .isInstanceOf(DomainException.class).hasMessageContaining("condition");
        assertThatThrownBy(() -> CatalogRules.clean(new CopyData("A3", Condition.GOOD, today.plusDays(1)), today))
                .isInstanceOf(DomainException.class).hasMessageContaining("future");
        assertThat(CatalogRules.clean(new CopyData(" A3 ", Condition.GOOD, today), today).shelfLocation())
                .isEqualTo("A3");
    }

    private static MediaItemData withMetadata(MediaItemData d, OnlineMetadata m) {
        return new MediaItemData(d.kind(), d.title(), d.genre(), d.language(), d.year(), d.tags(), d.notes(),
                d.lowStockThreshold(), d.isbn(), d.authors(), d.publisher(), d.pageCount(), d.director(), d.studio(),
                d.runtimeMinutes(), d.discFormat(), m, d.personalRating());
    }

    private static OnlineMetadata google(String cover, Double rating) {
        return new OnlineMetadata(MetadataSource.GOOGLE_BOOKS, " A desert planet. ", cover, rating, null, 12,
                "https://books.google.com/books?id=B1hSG45JCX4C", java.time.LocalDate.of(2026, 11, 10));
    }

    @Test
    void onlineMetadataIsKeptWithItsSourceAndScale() {
        OnlineMetadata m = CatalogRules.clean(withMetadata(book("Dune", List.of("Frank Herbert"), null),
                google("https://books.google.com/cover.jpg", 4.0))).onlineMetadata();
        assertThat(m.synopsis()).isEqualTo("A desert planet.");
        assertThat(m.ratingScale()).isEqualTo(5);
        assertThat(m.ratingCount()).isEqualTo(12);
    }

    @Test
    void onlineMetadataMustComeFromTheRightSourceAndUseHttpsLinks() {
        assertThatThrownBy(() -> CatalogRules.clean(withMetadata(dvd("Blade Runner 2049"), google(null, null))))
                .isInstanceOf(DomainException.class).hasMessageContaining("must come from OMDb");
        assertThatThrownBy(() -> CatalogRules.clean(withMetadata(book("Dune", List.of("F"), null),
                google("javascript:alert(1)", null))))
                .isInstanceOf(DomainException.class).hasMessageContaining("https");
        assertThatThrownBy(() -> CatalogRules.clean(withMetadata(book("Dune", List.of("F"), null),
                google(null, 7.5))))
                .isInstanceOf(DomainException.class).hasMessageContaining("between 0 and 5");
    }

    @Test
    void metadataWithoutSynopsisCoverOrRatingIsDropped() {
        OnlineMetadata empty = new OnlineMetadata(MetadataSource.GOOGLE_BOOKS, " ", null, null, null, null,
                "https://books.google.com/x", null);
        assertThat(CatalogRules.clean(withMetadata(book("Dune", List.of("F"), null), empty)).onlineMetadata())
                .isNull();
    }

    @Test
    void thePersonalRatingIsOneToFiveStars() { // FR-58, step 11
        MediaItemData rated = CatalogRules.clean(withRating(book("Dune", List.of("Frank Herbert"), null), 5));
        org.assertj.core.api.Assertions.assertThat(rated.personalRating()).isEqualTo(5);
        assertThatThrownBy(() -> CatalogRules.clean(withRating(book("Dune", List.of("Frank Herbert"), null), 6)))
                .isInstanceOf(DomainException.class).hasMessage("The personal rating must be between 1 and 5 stars.");
        assertThatThrownBy(() -> CatalogRules.clean(withRating(book("Dune", List.of("Frank Herbert"), null), 0)))
                .isInstanceOf(DomainException.class);
    }

    private static MediaItemData withRating(MediaItemData d, Integer rating) {
        return new MediaItemData(d.kind(), d.title(), d.genre(), d.language(), d.year(), d.tags(), d.notes(),
                d.lowStockThreshold(), d.isbn(), d.authors(), d.publisher(), d.pageCount(), d.director(), d.studio(),
                d.runtimeMinutes(), d.discFormat(), d.onlineMetadata(), rating);
    }
}
