package com.coastline.plms.application.metadata;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

import com.coastline.plms.application.metadata.MetadataServiceException.Reason;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.Isbn;
import com.coastline.plms.domain.catalog.MetadataSource;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository.ApiKeys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Control object MetadataLookupControl of the analysis model (UC-4 Retrieve Online Metadata, Figure 3.8): asks
 * Google Books (books) or OMDb (DVDs) and returns the results for review; nothing is stored here – the accepted
 * fields reach the catalog through the normal catalog commands (FR-23). Every lookup stops after the time limit
 * (FR-25, NFR-10). Also manages the API keys of the services (NFR-20).
 */
@Service
public class MetadataLookupControl {

    private static final Logger log = LoggerFactory.getLogger(MetadataLookupControl.class);
    private static final Pattern KEY = Pattern.compile("[A-Za-z0-9_\\-]{4,100}");

    private final BookMetadataGateway books;
    private final FilmMetadataGateway films;
    private final LibraryRepository libraries;
    private final Duration timeout;
    private final String defaultGoogleBooksKey;

    public MetadataLookupControl(BookMetadataGateway books, FilmMetadataGateway films, LibraryRepository libraries,
            @Value("${plms.metadata.timeout}") Duration timeout,
            @Value("${plms.metadata.google-books-key:}") String defaultGoogleBooksKey) {
        this.books = books;
        this.films = films;
        this.libraries = libraries;
        this.timeout = timeout;
        this.defaultGoogleBooksKey = defaultGoogleBooksKey == null || defaultGoogleBooksKey.isBlank() ? null
                : defaultGoogleBooksKey.trim();
    }

    /** FR-21: by ISBN if one is given, otherwise by title, by author or by both. */
    public List<MetadataResult> lookupBook(UUID libraryId, String isbn, String title, String author) {
        String key = googleBooksKey(libraryId);
        Instant deadline = Instant.now().plus(timeout);
        if (isbn != null && !isbn.isBlank()) {
            String clean = Isbn.normalize(isbn).orElseThrow(() -> new DomainException(ErrorCode.VALIDATION,
                    "\"" + isbn.trim() + "\" is not a valid ISBN.", "Check the number and try again."));
            return call(MetadataSource.GOOGLE_BOOKS, key != null, () -> books.byIsbn(clean, key, deadline));
        }
        String t = blankToNull(title);
        String a = blankToNull(author);
        if (t == null && a == null) {
            throw new DomainException(ErrorCode.VALIDATION, "Enter an ISBN, a title or an author to search for.",
                    "Type one of them, then search again.", Map.of("field", "title"));
        }
        return call(MetadataSource.GOOGLE_BOOKS, key != null, () -> books.byTitleOrAuthor(t, a, key, deadline));
    }

    /** FR-22: by title, optionally with the year. */
    public List<MetadataResult> lookupDvd(UUID libraryId, String title, Integer year) {
        String key = libraries.apiKeys(libraryId).omdb();
        if (key == null) {
            throw new DomainException(ErrorCode.METADATA_KEY_MISSING,
                    "Online details for DVDs come from OMDb, which needs an API key.",
                    "Enter your free OMDb API key in Settings → Online details, or enter the details yourself.");
        }
        String t = required(title);
        Instant deadline = Instant.now().plus(timeout);
        return call(MetadataSource.OMDB, true, () -> films.byTitle(t, year, key, deadline));
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String required(String title) {
        if (title == null || title.isBlank()) {
            throw new DomainException(ErrorCode.VALIDATION, "Enter an ISBN or a title to search for.",
                    "Type the title, then search again.", Map.of("field", "title"));
        }
        return title.trim();
    }

    private interface Lookup {
        List<MetadataResult> run();
    }

    private List<MetadataResult> call(MetadataSource source, boolean withKey, Lookup lookup) {
        try {
            return lookup.run();
        } catch (MetadataServiceException e) {
            log.info("{} lookup failed: {} ({})", source.label(), e.reason(), e.getMessage());
            throw explain(source, withKey, e);
        }
    }

    /** NFR-2: the cause and the next step for each kind of failure. */
    private DomainException explain(MetadataSource source, boolean withKey, MetadataServiceException e) {
        String name = source.label();
        String manual = "You can enter the details yourself and save.";
        long seconds = Math.max(1, Math.round(timeout.toMillis() / 1000.0 + 0.4));
        return switch (e.reason()) {
            case TIMEOUT -> new DomainException(ErrorCode.METADATA_UNAVAILABLE,
                    name + " did not answer within " + seconds + " seconds.", "Try again later. " + manual);
            case UNREACHABLE -> new DomainException(ErrorCode.METADATA_UNAVAILABLE,
                    name + " cannot be reached at the moment.", "Try again later. " + manual);
            case LIMIT_REACHED -> source == MetadataSource.GOOGLE_BOOKS && !withKey
                    ? new DomainException(ErrorCode.METADATA_UNAVAILABLE,
                            "Google Books refused the request: the shared daily limit for requests without an API "
                                    + "key is used up.",
                            "Enter a free Google Books API key in Settings → Online details. " + manual)
                    : new DomainException(ErrorCode.METADATA_UNAVAILABLE,
                            name + " refused the request: the daily limit of the API key is reached.",
                            "Try again tomorrow. " + manual);
            case KEY_INVALID -> new DomainException(ErrorCode.METADATA_KEY_INVALID,
                    name + " does not accept the saved API key.",
                    "Check the key in Settings → Online details. " + manual);
            case FAILED -> new DomainException(ErrorCode.METADATA_UNAVAILABLE,
                    name + " sent an answer that PLMS cannot read.", "Try again later. " + manual);
        };
    }

    // ------------------------------------------------------------------ API keys (UC-18, NFR-20)

    /** What the devices may know about the keys: only whether one is saved and its last characters. */
    public record KeyStatus(boolean saved, String ending) {
        static KeyStatus of(String key) {
            return key == null ? new KeyStatus(false, null) : new KeyStatus(true, key.substring(key.length() - 4));
        }
    }

    public record KeysOverview(KeyStatus omdb, KeyStatus googleBooks, boolean googleBooksServerKey) {
    }

    public KeysOverview keys(UUID libraryId) {
        ApiKeys k = libraries.apiKeys(libraryId);
        return new KeysOverview(KeyStatus.of(k.omdb()), KeyStatus.of(k.googleBooks()), defaultGoogleBooksKey != null);
    }

    /** The answer to saving a key: {@code checked} is false if the service could not be asked. */
    public record SavedKey(KeyStatus status, boolean checked) {
    }

    /**
     * Saves the key after asking the service whether it accepts it. If the service cannot be reached, the key is
     * saved unchecked. {@code null} removes the key.
     */
    public SavedKey saveKey(UUID libraryId, MetadataSource source, String rawKey) {
        if (rawKey == null || rawKey.isBlank()) {
            store(libraryId, source, null);
            return new SavedKey(KeyStatus.of(null), true);
        }
        String key = rawKey.trim();
        if (!KEY.matcher(key).matches()) {
            throw new DomainException(ErrorCode.VALIDATION, "This does not look like an API key.",
                    "Copy the key again, without spaces, and save.", Map.of("field", "key"));
        }
        Instant deadline = Instant.now().plus(timeout);
        boolean checked = true;
        try {
            if (source == MetadataSource.OMDB) {
                films.checkKey(key, deadline);
            } else {
                books.checkKey(key, deadline);
            }
        } catch (MetadataServiceException e) {
            if (e.reason() == Reason.KEY_INVALID) {
                throw new DomainException(ErrorCode.VALIDATION,
                        source.label() + " does not accept this key"
                                + (e.getMessage() == null || e.getMessage().isBlank() ? "." : ": " + e.getMessage()),
                        source == MetadataSource.OMDB
                                ? "Check the key in the e-mail from OMDb; it must be activated with the link in it."
                                : "Check the key and that the Books API is enabled for its project.",
                        Map.of("field", "key"));
            }
            // a reached limit means that the key itself is accepted
            checked = e.reason() == Reason.LIMIT_REACHED;
        }
        store(libraryId, source, key);
        return new SavedKey(KeyStatus.of(key), checked);
    }

    private void store(UUID libraryId, MetadataSource source, String key) {
        if (source == MetadataSource.OMDB) {
            libraries.saveOmdbKey(libraryId, key);
        } else {
            libraries.saveGoogleBooksKey(libraryId, key);
        }
    }

    private String googleBooksKey(UUID libraryId) {
        String own = libraries.apiKeys(libraryId).googleBooks();
        return own != null ? own : defaultGoogleBooksKey;
    }
}
