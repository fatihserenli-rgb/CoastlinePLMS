package com.coastline.plms.infrastructure.metadata;

import static com.coastline.plms.infrastructure.metadata.JsonHttp.https;
import static com.coastline.plms.infrastructure.metadata.JsonHttp.text;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.coastline.plms.application.metadata.BookMetadataGateway;
import com.coastline.plms.application.metadata.MetadataResult;
import com.coastline.plms.application.metadata.MetadataServiceException;
import com.coastline.plms.application.metadata.MetadataServiceException.Reason;
import com.coastline.plms.domain.catalog.Isbn;
import com.coastline.plms.domain.catalog.MetadataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * GoogleBooksGateway of the analysis model: the volumes search of the Google Books API (FR-21, NFR-19). Without an
 * API key Google shares one small daily quota among all callers; with a key the quota of the key applies.
 */
@Component
public class GoogleBooksGateway implements BookMetadataGateway {

    private static final String CHECK_ISBN = "9780441013593";

    private final JsonHttp http;
    private final String baseUrl;

    public GoogleBooksGateway(JsonHttp http, @Value("${plms.metadata.google-books-url}") String baseUrl) {
        this.http = http;
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    }

    @Override
    public List<MetadataResult> byIsbn(String isbn, String apiKey, Instant deadline) {
        return search("isbn:" + isbn, apiKey, 3, deadline);
    }

    @Override
    public List<MetadataResult> byTitleOrAuthor(String title, String author, String apiKey, Instant deadline) {
        String q = String.join(" ", java.util.stream.Stream.of(
                title == null ? null : "intitle:" + title,
                author == null ? null : "inauthor:" + author).filter(java.util.Objects::nonNull).toList());
        // only an author: more results, so that the librarian can pick the book from the list
        return search(q, apiKey, title == null ? 10 : 5, deadline);
    }

    @Override
    public void checkKey(String apiKey, Instant deadline) {
        search("isbn:" + CHECK_ISBN, apiKey, 1, deadline);
    }

    private List<MetadataResult> search(String q, String apiKey, int max, Instant deadline) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("q", q);
        params.put("maxResults", max);
        params.put("printType", "books");
        params.put("key", apiKey);
        JsonHttp.Answer a = http.get(baseUrl + "/volumes?" + JsonHttp.query(params), deadline);
        if (a.status() != 200) {
            throw failure(a);
        }
        List<MetadataResult> out = new ArrayList<>();
        for (JsonNode item : a.body().path("items")) {
            MetadataResult r = volume(item);
            if (r != null) {
                out.add(r);
            }
        }
        return out;
    }

    private static MetadataServiceException failure(JsonHttp.Answer a) {
        JsonNode error = a.body().path("error");
        String message = text(error.path("message"));
        String reason = text(error.path("errors").path(0).path("reason"));
        String detail = "HTTP " + a.status() + (message == null ? "" : ": " + message);
        if (a.status() == 429 || "rateLimitExceeded".equals(reason) || "dailyLimitExceeded".equals(reason)) {
            return new MetadataServiceException(Reason.LIMIT_REACHED, detail);
        }
        if (a.status() == 400 || a.status() == 403) {
            // "API key not valid", or the Books API is not enabled for the project of the key
            return new MetadataServiceException(Reason.KEY_INVALID, message == null ? detail : message);
        }
        if (a.status() >= 500) {
            return new MetadataServiceException(Reason.UNREACHABLE, detail);
        }
        return new MetadataServiceException(Reason.FAILED, detail);
    }

    /** One volume of the answer; null if it has no title. */
    static MetadataResult volume(JsonNode item) {
        JsonNode v = item.path("volumeInfo");
        String title = text(v.path("title"));
        if (title == null) {
            return null;
        }
        String subtitle = text(v.path("subtitle"));
        String isbn13 = null;
        String isbn10 = null;
        for (JsonNode id : v.path("industryIdentifiers")) {
            String type = text(id.path("type"));
            String value = text(id.path("identifier"));
            if ("ISBN_13".equals(type)) {
                isbn13 = value;
            } else if ("ISBN_10".equals(type)) {
                isbn10 = value;
            }
        }
        String isbn = Isbn.normalize(isbn13 != null ? isbn13 : isbn10).orElse(null);
        JsonNode images = v.path("imageLinks");
        String cover = text(images.path("thumbnail"));
        if (cover == null) {
            cover = text(images.path("smallThumbnail"));
        }
        if (cover != null) {
            cover = cover.replace("&edge=curl", "");
        }
        Double rating = v.path("averageRating").isNumber() ? v.path("averageRating").asDouble() : null;
        Integer count = rating != null && v.path("ratingsCount").isNumber() ? v.path("ratingsCount").asInt() : null;
        int pages = v.path("pageCount").asInt(0);
        String link = text(v.path("canonicalVolumeLink"));
        if (link == null) {
            link = text(v.path("infoLink"));
        }
        List<String> categories = JsonHttp.texts(v.path("categories"));
        return new MetadataResult(MetadataSource.GOOGLE_BOOKS,
                subtitle == null ? title : title + ": " + subtitle,
                JsonHttp.texts(v.path("authors")),
                text(v.path("publisher")),
                pages > 0 ? pages : null,
                isbn,
                null, null, null,
                JsonHttp.year(text(v.path("publishedDate"))),
                categories.isEmpty() ? null : categories.get(0),
                JsonHttp.languageName(text(v.path("language"))),
                JsonHttp.plainText(text(v.path("description"))),
                https(cover),
                rating,
                rating == null ? null : 5,
                count,
                https(link));
    }
}
