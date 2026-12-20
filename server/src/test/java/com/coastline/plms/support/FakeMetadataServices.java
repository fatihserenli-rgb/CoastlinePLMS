package com.coastline.plms.support;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

/**
 * Stands in for Google Books and OMDb in the tests: answers like the real services (shortened answers of the real
 * APIs) and records the requests. Started once per test run.
 */
public final class FakeMetadataServices {

    public static final String OMDB_KEY = "good-omdb-key";
    public static final String BAD_GOOGLE_KEY = "bad-google-key";

    private static FakeMetadataServices instance;

    private final HttpServer server;
    /** Query strings of all requests, e.g. "q=isbn:9780441013593&maxResults=3&printType=books". */
    public final List<String> requests = new CopyOnWriteArrayList<>();
    /** Google Books answers 429 to requests without a key (as it does when the shared quota is used up). */
    public volatile boolean googleQuotaUsedUp;
    /** Delay of every answer. */
    public volatile int delayMs;

    public static synchronized FakeMetadataServices get() {
        if (instance == null) {
            try {
                instance = new FakeMetadataServices();
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        }
        return instance;
    }

    private FakeMetadataServices() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/books/v1/volumes", this::googleBooks);
        server.createContext("/omdb/", this::omdb);
        server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        server.start();
    }

    public String googleBooksUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/books/v1";
    }

    public String omdbUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort() + "/omdb/";
    }

    public void reset() {
        requests.clear();
        googleQuotaUsedUp = false;
        delayMs = 0;
    }

    // ------------------------------------------------------------------ Google Books

    private void googleBooks(HttpExchange ex) throws IOException {
        Map<String, String> p = params(ex);
        String q = p.getOrDefault("q", "");
        String key = p.get("key");
        if (BAD_GOOGLE_KEY.equals(key)) {
            send(ex, 400, """
                    {"error":{"code":400,"message":"API key not valid. Please pass a valid API key.",
                     "errors":[{"reason":"badRequest"}]}}""");
        } else if (googleQuotaUsedUp && key == null) {
            send(ex, 429, """
                    {"error":{"code":429,"message":"Quota exceeded for quota metric 'Queries'",
                     "errors":[{"reason":"rateLimitExceeded"}]}}""");
        } else if (q.equals("isbn:9780441013593")) {
            send(ex, 200, "{\"kind\":\"books#volumes\",\"totalItems\":1,\"items\":[" + DUNE + "]}");
        } else if (q.startsWith("intitle:dune") || q.equals("inauthor:frank herbert")) {
            send(ex, 200, "{\"kind\":\"books#volumes\",\"totalItems\":2,\"items\":[" + DUNE + "," + DUNE_MESSIAH + "]}");
        } else {
            send(ex, 200, "{\"kind\":\"books#volumes\",\"totalItems\":0}");
        }
    }

    private static final String DUNE = """
            {"kind":"books#volume","id":"B1hSG45JCX4C","volumeInfo":{"title":"Dune","authors":["Frank Herbert"],
             "publisher":"Penguin","publishedDate":"2005-08-02",
             "description":"<p>Set on the desert planet <b>Arrakis</b>, Dune is the story of Paul Atreides.</p><p>Herbert&#39;s masterpiece.</p>",
             "industryIdentifiers":[{"type":"ISBN_10","identifier":"0441013597"},{"type":"ISBN_13","identifier":"9780441013593"}],
             "pageCount":896,"printType":"BOOK","categories":["Fiction"],"averageRating":4.5,"ratingsCount":1234,
             "imageLinks":{"smallThumbnail":"http://books.google.com/books/content?id=B1hSG45JCX4C&printsec=frontcover&img=1&zoom=5&edge=curl&source=gbs_api",
              "thumbnail":"http://books.google.com/books/content?id=B1hSG45JCX4C&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api"},
             "language":"en","infoLink":"http://books.google.com/books?id=B1hSG45JCX4C&dq=isbn:9780441013593",
             "canonicalVolumeLink":"https://books.google.com/books/about/Dune.html?id=B1hSG45JCX4C"}}""";

    private static final String DUNE_MESSIAH = """
            {"kind":"books#volume","id":"x2","volumeInfo":{"title":"Dune Messiah","authors":["Frank Herbert"],
             "publishedDate":"1969","language":"en","infoLink":"https://books.google.com/books?id=x2"}}""";

    // ------------------------------------------------------------------ OMDb

    private void omdb(HttpExchange ex) throws IOException {
        Map<String, String> p = params(ex);
        if (!OMDB_KEY.equals(p.get("apikey"))) {
            send(ex, 401, "{\"Response\":\"False\",\"Error\":\"Invalid API key!\"}");
            return;
        }
        String search = p.getOrDefault("s", "").toLowerCase(java.util.Locale.ROOT);
        String id = p.get("i");
        if (search.equals("interstellar")) {
            send(ex, 200, """
                    {"Search":[{"Title":"Interstellar","Year":"2014","imdbID":"tt0816692","Type":"movie","Poster":"N/A"},
                     {"Title":"Interstellar: The Game","Year":"2015","imdbID":"tt9999999","Type":"game","Poster":"N/A"}],
                     "totalResults":"2","Response":"True"}""");
        } else if (search.equals("breaking bad")) {
            send(ex, 200, """
                    {"Search":[{"Title":"Breaking Bad","Year":"2008–2013","imdbID":"tt0903747","Type":"series","Poster":"N/A"}],
                     "totalResults":"1","Response":"True"}""");
        } else if (!search.isEmpty()) {
            send(ex, 200, "{\"Response\":\"False\",\"Error\":\"Movie not found!\"}");
        } else if ("tt0816692".equals(id)) {
            send(ex, 200, """
                    {"Title":"Interstellar","Year":"2014","Rated":"PG-13","Runtime":"169 min",
                     "Genre":"Adventure, Drama, Sci-Fi","Director":"Christopher Nolan","Plot":"A team of explorers travel through a wormhole in space.",
                     "Language":"English","Poster":"https://m.media-amazon.com/images/M/interstellar.jpg",
                     "imdbRating":"8.7","imdbVotes":"2,134,567","imdbID":"tt0816692","Type":"movie",
                     "Production":"N/A","Response":"True"}""");
        } else if ("tt0903747".equals(id)) {
            send(ex, 200, """
                    {"Title":"Breaking Bad","Year":"2008–2013","Runtime":"49 min","Genre":"Crime, Drama, Thriller",
                     "Director":"N/A","Plot":"A chemistry teacher turns to making methamphetamine.","Language":"English, Spanish",
                     "Poster":"N/A","imdbRating":"9.5","imdbVotes":"2,000,000","imdbID":"tt0903747","Type":"series","Response":"True"}""");
        } else {
            send(ex, 200, "{\"Response\":\"False\",\"Error\":\"Incorrect IMDb ID.\"}");
        }
    }

    // ------------------------------------------------------------------ helpers

    private Map<String, String> params(HttpExchange ex) {
        String raw = ex.getRequestURI().getRawQuery();
        requests.add(raw == null ? "" : URLDecoder.decode(raw, StandardCharsets.UTF_8));
        Map<String, String> p = new HashMap<>();
        if (raw != null) {
            for (String pair : raw.split("&")) {
                int i = pair.indexOf('=');
                if (i > 0) {
                    p.put(URLDecoder.decode(pair.substring(0, i), StandardCharsets.UTF_8),
                            URLDecoder.decode(pair.substring(i + 1), StandardCharsets.UTF_8));
                }
            }
        }
        return p;
    }

    private void send(HttpExchange ex, int status, String body) throws IOException {
        if (delayMs > 0) {
            try {
                Thread.sleep(delayMs);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
        try {
            ex.sendResponseHeaders(status, bytes.length);
            try (OutputStream out = ex.getResponseBody()) {
                out.write(bytes);
            }
        } catch (IOException e) {
            // the client has given up (timeout test)
        } finally {
            ex.close();
        }
    }
}
