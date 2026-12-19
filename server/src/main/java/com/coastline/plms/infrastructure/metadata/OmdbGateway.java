package com.coastline.plms.infrastructure.metadata;

import static com.coastline.plms.infrastructure.metadata.JsonHttp.https;
import static com.coastline.plms.infrastructure.metadata.JsonHttp.text;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import com.coastline.plms.application.metadata.FilmMetadataGateway;
import com.coastline.plms.application.metadata.MetadataResult;
import com.coastline.plms.application.metadata.MetadataServiceException;
import com.coastline.plms.application.metadata.MetadataServiceException.Reason;
import com.coastline.plms.domain.catalog.MetadataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/**
 * OmdbGateway of the analysis model: the OMDb API (FR-22, NFR-20). A title search returns only short entries, so
 * the details of the first results are requested in parallel.
 */
@Component
public class OmdbGateway implements FilmMetadataGateway {

    /** Interstellar – used to check a key. */
    private static final String CHECK_ID = "tt0816692";
    private static final int MAX_RESULTS = 5;

    private final JsonHttp http;
    private final String baseUrl;

    public OmdbGateway(JsonHttp http, @Value("${plms.metadata.omdb-url}") String baseUrl) {
        this.http = http;
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
    }

    @Override
    public List<MetadataResult> byTitle(String title, Integer year, String apiKey, Instant deadline) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("apikey", apiKey);
        params.put("s", title);
        params.put("y", year);
        JsonHttp.Answer a = http.get(url(params), deadline);
        JsonNode body = checked(a);
        if (body == null) {
            return List.of(); // "Movie not found!" or "Too many results."
        }
        List<String> ids = new ArrayList<>();
        for (JsonNode entry : body.path("Search")) {
            String type = text(entry.path("Type"));
            String id = text(entry.path("imdbID"));
            if (id != null && ("movie".equals(type) || "series".equals(type)) && ids.size() < MAX_RESULTS) {
                ids.add(id);
            }
        }
        List<CompletableFuture<MetadataResult>> details = ids.stream()
                .map(id -> http.getAsync(url(details(apiKey, id)), deadline)
                        .thenApply(OmdbGateway::checked)
                        .thenApply(b -> b == null ? null : title(b)))
                .toList();
        try {
            CompletableFuture.allOf(details.toArray(CompletableFuture[]::new))
                    .get(Math.max(1, Duration.between(Instant.now(), deadline).toMillis()), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            throw new MetadataServiceException(Reason.TIMEOUT, "details not complete in time");
        } catch (ExecutionException e) {
            throw JsonHttp.translate(e.getCause() instanceof java.util.concurrent.CompletionException c
                    ? c.getCause() : e.getCause());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new MetadataServiceException(Reason.UNREACHABLE, "interrupted");
        }
        return details.stream().map(CompletableFuture::join).filter(Objects::nonNull).toList();
    }

    @Override
    public void checkKey(String apiKey, Instant deadline) {
        checked(http.get(url(details(apiKey, CHECK_ID)), deadline));
    }

    private static Map<String, Object> details(String apiKey, String id) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("apikey", apiKey);
        params.put("i", id);
        params.put("plot", "full");
        return params;
    }

    private String url(Map<String, Object> params) {
        return baseUrl + "?" + JsonHttp.query(params);
    }

    /** The body of a successful answer; null for "not found"; otherwise a {@link MetadataServiceException}. */
    private static JsonNode checked(JsonHttp.Answer a) {
        JsonNode body = a.body();
        if (a.status() == 200 && "True".equals(text(body.path("Response")))) {
            return body;
        }
        String error = text(body.path("Error"));
        String e = error == null ? "" : error.toLowerCase(java.util.Locale.ROOT);
        if (e.contains("limit")) {
            return fail(Reason.LIMIT_REACHED, error);
        }
        if (e.contains("api key") || a.status() == 401) {
            return fail(Reason.KEY_INVALID, error);
        }
        if (e.contains("not found") || e.contains("too many results")) {
            return null;
        }
        if (a.status() >= 500) {
            return fail(Reason.UNREACHABLE, "HTTP " + a.status());
        }
        return fail(Reason.FAILED, "HTTP " + a.status() + (error == null ? "" : ": " + error));
    }

    private static JsonNode fail(Reason reason, String detail) {
        throw new MetadataServiceException(reason, detail);
    }

    /** The details of one film or series. */
    static MetadataResult title(JsonNode b) {
        String title = text(b.path("Title"));
        if (title == null) {
            return null;
        }
        String id = text(b.path("imdbID"));
        String rating = text(b.path("imdbRating"));
        Double average = null;
        try {
            average = rating == null ? null : Double.valueOf(rating);
        } catch (NumberFormatException ignored) {
            // "N/A" and the like
        }
        return new MetadataResult(MetadataSource.OMDB,
                title,
                List.of(), null, null, null,
                text(b.path("Director")),
                text(b.path("Production")),
                JsonHttp.number(text(b.path("Runtime"))),
                JsonHttp.year(text(b.path("Year"))),
                first(text(b.path("Genre"))),
                first(text(b.path("Language"))),
                text(b.path("Plot")),
                https(text(b.path("Poster"))),
                average,
                average == null ? null : 10,
                average == null ? null : JsonHttp.number(text(b.path("imdbVotes"))),
                id == null ? null : "https://www.imdb.com/title/" + id + "/");
    }

    /** "Adventure" from "Adventure, Drama, Sci-Fi". */
    private static String first(String list) {
        if (list == null) {
            return null;
        }
        String f = list.split(",")[0].trim();
        return f.isEmpty() ? null : f;
    }
}
