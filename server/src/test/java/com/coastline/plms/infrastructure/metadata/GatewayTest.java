package com.coastline.plms.infrastructure.metadata;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.List;

import com.coastline.plms.application.metadata.MetadataResult;
import com.coastline.plms.application.metadata.MetadataServiceException;
import com.coastline.plms.support.FakeMetadataServices;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** The gateways against the stand-ins of the services, without Spring. */
class GatewayTest {

    final FakeMetadataServices services = FakeMetadataServices.get();
    final JsonHttp http = new JsonHttp(JsonMapper.builder().build());
    final OmdbGateway omdb = new OmdbGateway(http, services.omdbUrl());
    final GoogleBooksGateway google = new GoogleBooksGateway(http, services.googleBooksUrl());

    @BeforeEach
    void reset() {
        services.reset();
    }

    Instant soon() {
        return Instant.now().plusSeconds(3);
    }

    @Test
    void omdbSearchesAndFetchesTheDetails() {
        List<MetadataResult> r = omdb.byTitle("Interstellar", null, FakeMetadataServices.OMDB_KEY, soon());
        assertThat(r).as(services.requests.toString()).extracting(MetadataResult::title).containsExactly("Interstellar");
    }

    @Test
    void aReachedLimitIsRecognisedWhateverTheLanguageOfTheComputer() {
        // String.toLowerCase() without a locale turns "LIMIT" into "lımıt" on a Turkish Windows
        java.util.Locale before = java.util.Locale.getDefault();
        java.util.Locale.setDefault(java.util.Locale.forLanguageTag("tr-TR"));
        try {
            assertThat(omdb.byTitle("Interstellar", null, FakeMetadataServices.OMDB_KEY, soon())).hasSize(1);
        } finally {
            java.util.Locale.setDefault(before);
        }
    }

    @Test
    void omdbRefusesAWrongKey() {
        assertThatThrownBy(() -> omdb.checkKey("nope-1", soon())).isInstanceOf(MetadataServiceException.class)
                .extracting(e -> ((MetadataServiceException) e).reason())
                .isEqualTo(MetadataServiceException.Reason.KEY_INVALID);
    }

    @Test
    void anUnknownTitleIsNoResult() {
        assertThat(omdb.byTitle("Nothing like this", 1999, FakeMetadataServices.OMDB_KEY, soon())).isEmpty();
        assertThat(services.requests.get(0)).contains("y=1999");
    }

    @Test
    void googleBooksAndOmdbAreCalledOverHttps() throws Exception { // NFR-19 (the answers are JSON: JsonHttp)
        String config;
        try (var in = getClass().getResourceAsStream("/application.yml")) {
            config = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        }
        assertThat(config).contains("google-books-url: ${PLMS_GOOGLE_BOOKS_URL:https://www.googleapis.com/books/v1}")
                .contains("omdb-url: ${PLMS_OMDB_URL:https://www.omdbapi.com/}");
    }

    @Test
    void htmlOfDescriptionsBecomesPlainText() {
        assertThat(JsonHttp.plainText("<p>One &amp; <i>two</i></p><p>Three<br>four</p>"))
                .isEqualTo("One & two\nThree\nfour");
        assertThat(JsonHttp.https("http://books.google.com/x")).isEqualTo("https://books.google.com/x");
        assertThat(JsonHttp.https("ftp://x")).isNull();
        assertThat(JsonHttp.year("2008–2013")).isEqualTo(2008);
        assertThat(JsonHttp.number("2,134,567")).isEqualTo(2134567);
    }

    @Test
    void googleNeedsAKeyWhenTheSharedQuotaIsUsedUp() {
        services.googleQuotaUsedUp = true;
        assertThatThrownBy(() -> google.byIsbn("9780441013593", null, soon()))
                .extracting(e -> ((MetadataServiceException) e).reason())
                .isEqualTo(MetadataServiceException.Reason.LIMIT_REACHED);
        assertThat(google.byIsbn("9780441013593", "some-key-1", soon())).hasSize(1);
    }
}
