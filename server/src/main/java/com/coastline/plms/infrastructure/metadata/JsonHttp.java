package com.coastline.plms.infrastructure.metadata;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import com.coastline.plms.application.metadata.MetadataServiceException;
import com.coastline.plms.application.metadata.MetadataServiceException.Reason;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * HTTPS + JSON requests to the online services (NFR-19, NFR-20). Every request has a deadline, so that the user
 * never waits longer than the time limit of NFR-10.
 */
@Component
public class JsonHttp {

    public record Answer(int status, JsonNode body) {
    }

    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    private final ObjectMapper json;

    public JsonHttp(ObjectMapper json) {
        this.json = json;
    }

    public Answer get(String url, Instant deadline) {
        try {
            return getAsync(url, deadline).join();
        } catch (java.util.concurrent.CompletionException e) {
            throw translate(e.getCause());
        }
    }

    public CompletableFuture<Answer> getAsync(String url, Instant deadline) {
        Duration left = Duration.between(Instant.now(), deadline);
        if (left.isNegative() || left.isZero()) {
            return CompletableFuture.failedFuture(new MetadataServiceException(Reason.TIMEOUT, "time is up"));
        }
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(left)
                .header("Accept", "application/json")
                .header("User-Agent", "PLMS")
                .GET()
                .build();
        return client.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
                .thenApply(r -> new Answer(r.statusCode(), parse(r.body())));
    }

    private JsonNode parse(String body) {
        try {
            return body == null || body.isBlank() ? json.missingNode() : json.readTree(body);
        } catch (RuntimeException e) {
            throw new MetadataServiceException(Reason.FAILED, "the answer is not JSON");
        }
    }

    public static RuntimeException translate(Throwable e) {
        if (e instanceof MetadataServiceException m) {
            return m;
        }
        if (e instanceof HttpTimeoutException) {
            return new MetadataServiceException(Reason.TIMEOUT, "no answer in time");
        }
        if (e instanceof IOException) {
            return new MetadataServiceException(Reason.UNREACHABLE, e.toString());
        }
        return new MetadataServiceException(Reason.FAILED, String.valueOf(e));
    }

    /** "a=1&b=x%20y" from the non-null values. */
    public static String query(Map<String, ?> params) {
        return params.entrySet().stream()
                .filter(e -> e.getValue() != null)
                .map(e -> e.getKey() + "=" + URLEncoder.encode(String.valueOf(e.getValue()), StandardCharsets.UTF_8))
                .collect(Collectors.joining("&"));
    }

    // ------------------------------------------------------------------ helpers for reading the answers

    /** The text of a node; null for missing, null, empty or "N/A" (OMDb's "unknown"). */
    public static String text(JsonNode n) {
        if (n == null || n.isMissingNode() || n.isNull()) {
            return null;
        }
        String s = n.asString().trim();
        return s.isEmpty() || s.equals("N/A") ? null : s;
    }

    public static List<String> texts(JsonNode array) {
        List<String> out = new ArrayList<>();
        if (array != null && array.isArray()) {
            for (JsonNode n : array) {
                String t = text(n);
                if (t != null) {
                    out.add(t);
                }
            }
        }
        return out;
    }

    private static final Pattern YEAR = Pattern.compile("(\\d{4})");
    private static final Pattern NUMBER = Pattern.compile("(\\d[\\d,]*)");

    /** 2005 from "2005-08-02", "2005" or "2008–2013". */
    public static Integer year(String s) {
        Matcher m = s == null ? null : YEAR.matcher(s);
        return m != null && m.find() ? Integer.valueOf(m.group(1)) : null;
    }

    /** 169 from "169 min", 1234567 from "1,234,567". */
    public static Integer number(String s) {
        Matcher m = s == null ? null : NUMBER.matcher(s);
        if (m == null || !m.find()) {
            return null;
        }
        try {
            int v = Integer.parseInt(m.group(1).replace(",", ""));
            return v > 0 ? v : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** Images and links are always used over https (http addresses of the services are changed). */
    public static String https(String url) {
        if (url == null) {
            return null;
        }
        String u = url.startsWith("http://") ? "https://" + url.substring(7) : url;
        return u.startsWith("https://") ? u : null;
    }

    /** "English" for "en". */
    public static String languageName(String code) {
        if (code == null) {
            return null;
        }
        String name = Locale.forLanguageTag(code).getDisplayLanguage(Locale.ENGLISH);
        return name.isBlank() ? code : name;
    }

    private static final Pattern BREAK = Pattern.compile("(?i)<\\s*(br|/p|/div|/li)\\s*/?>");
    private static final Pattern TAG = Pattern.compile("<[^>]*>");

    /** Descriptions of Google Books may contain simple HTML; the synopsis is stored as plain text. */
    public static String plainText(String html) {
        if (html == null) {
            return null;
        }
        String s = BREAK.matcher(html).replaceAll("\n");
        s = TAG.matcher(s).replaceAll("");
        s = s.replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'").replace("&lt;", "<")
                .replace("&gt;", ">").replace("&nbsp;", " ").replace("&amp;", "&");
        s = s.replaceAll("[ \\t]+", " ").replaceAll("\\n\\s*\\n+", "\n\n").trim();
        return s.isEmpty() ? null : s;
    }
}
