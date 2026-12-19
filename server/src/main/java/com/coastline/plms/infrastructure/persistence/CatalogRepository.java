package com.coastline.plms.infrastructure.persistence;

import java.sql.Array;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.catalog.Condition;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyData;
import com.coastline.plms.domain.catalog.CopyEvent;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.catalog.MediaKind;
import com.coastline.plms.domain.catalog.MetadataSource;
import com.coastline.plms.domain.catalog.OnlineMetadata;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores media items and copies (tables media_item, copy). */
@Repository
public class CatalogRepository {

    private final JdbcClient jdbc;

    public CatalogRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    // ------------------------------------------------------------------ media items

    public void insertItem(MediaItem item) {
        MediaItemData d = item.data();
        jdbc.sql("""
                INSERT INTO media_item (id, library_id, kind, title, genre, language, release_year, tags, notes,
                    low_stock_threshold, isbn, authors, publisher, page_count, director, studio, runtime_minutes,
                    disc_format, meta_source, meta_synopsis, meta_cover_image, meta_rating, meta_rating_scale,
                    meta_rating_count, meta_source_link, meta_retrieved_on, personal_rating, created_at, updated_at,
                    deleted_at, version)
                VALUES (:id, :lib, :kind, :title, :genre, :language, :year, :tags, :notes, :threshold, :isbn,
                    :authors, :publisher, :pages, :director, :studio, :runtime, :format, :metaSource, :metaSynopsis,
                    :metaCover, :metaRating, :metaScale, :metaCount, :metaLink, :metaRetrieved, :personalRating,
                    :created, :updated, NULL, :version)
                """)
                .param("id", item.id())
                .param("lib", item.libraryId())
                .param("created", Jdbc.ts(item.createdAt()))
                .params(itemParams(d, item))
                .update();
    }

    public void updateItem(MediaItem item) {
        jdbc.sql("""
                UPDATE media_item SET kind = :kind, title = :title, genre = :genre, language = :language,
                    release_year = :year, tags = :tags, notes = :notes, low_stock_threshold = :threshold,
                    isbn = :isbn, authors = :authors, publisher = :publisher, page_count = :pages,
                    director = :director, studio = :studio, runtime_minutes = :runtime, disc_format = :format,
                    meta_source = :metaSource, meta_synopsis = :metaSynopsis, meta_cover_image = :metaCover,
                    meta_rating = :metaRating, meta_rating_scale = :metaScale, meta_rating_count = :metaCount,
                    meta_source_link = :metaLink, meta_retrieved_on = :metaRetrieved,
                    personal_rating = :personalRating, updated_at = :updated, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", item.id())
                .param("lib", item.libraryId())
                .params(itemParams(item.data(), item))
                .update();
    }

    private static java.util.Map<String, Object> itemParams(MediaItemData d, MediaItem item) {
        java.util.Map<String, Object> p = new java.util.HashMap<>();
        p.put("kind", d.kind().name());
        p.put("title", d.title());
        p.put("genre", d.genre());
        p.put("language", d.language());
        p.put("year", d.year());
        p.put("tags", d.tags().toArray(String[]::new));
        p.put("notes", d.notes());
        p.put("threshold", d.lowStockThreshold() == null ? 0 : d.lowStockThreshold());
        p.put("isbn", d.isbn());
        p.put("authors", d.authors().toArray(String[]::new));
        p.put("publisher", d.publisher());
        p.put("pages", d.pageCount());
        p.put("director", d.director());
        p.put("studio", d.studio());
        p.put("runtime", d.runtimeMinutes());
        p.put("format", d.discFormat());
        p.put("personalRating", d.personalRating());
        OnlineMetadata m = d.onlineMetadata();
        p.put("metaSource", m == null ? null : m.source().name());
        p.put("metaSynopsis", m == null ? null : m.synopsis());
        p.put("metaCover", m == null ? null : m.coverImage());
        p.put("metaRating", m == null ? null : m.averageRating());
        p.put("metaScale", m == null ? null : m.ratingScale());
        p.put("metaCount", m == null ? null : m.ratingCount());
        p.put("metaLink", m == null ? null : m.sourceLink());
        p.put("metaRetrieved", m == null || m.retrievedOn() == null ? null : Date.valueOf(m.retrievedOn()));
        p.put("updated", Jdbc.ts(item.updatedAt()));
        p.put("version", item.version());
        return p;
    }

    public Optional<MediaItem> findItem(UUID libraryId, UUID id) {
        return jdbc.sql("SELECT * FROM media_item WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query(CatalogRepository::mapItem)
                .optional();
    }

    /** Media items (also removed ones) changed after the given version, oldest change first. */
    public List<MediaItem> itemsChangedSince(UUID libraryId, long since, long upTo, int limit) {
        return jdbc.sql("""
                SELECT * FROM media_item WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(CatalogRepository::mapItem)
                .list();
    }

    // ------------------------------------------------------------------ copies

    public void insertCopy(Copy c) {
        jdbc.sql("""
                INSERT INTO copy (id, library_id, media_item_id, shelf_location, condition, status, acquisition_date,
                    created_at, updated_at, deleted_at, version)
                VALUES (:id, :lib, :item, :shelf, :condition, :status, :acquired, :created, :updated, NULL, :version)
                """)
                .param("id", c.id())
                .param("lib", c.libraryId())
                .param("item", c.mediaItemId())
                .param("shelf", c.data().shelfLocation())
                .param("condition", c.data().condition().name())
                .param("status", c.status().name())
                .param("acquired", c.data().acquisitionDate() == null ? null : Date.valueOf(c.data().acquisitionDate()))
                .param("created", Jdbc.ts(c.createdAt()))
                .param("updated", Jdbc.ts(c.updatedAt()))
                .param("version", c.version())
                .update();
    }

    public void updateCopy(Copy c) {
        jdbc.sql("""
                UPDATE copy SET shelf_location = :shelf, condition = :condition, status = :status,
                    acquisition_date = :acquired, updated_at = :updated, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", c.id())
                .param("lib", c.libraryId())
                .param("shelf", c.data().shelfLocation())
                .param("condition", c.data().condition().name())
                .param("status", c.status().name())
                .param("acquired", c.data().acquisitionDate() == null ? null : Date.valueOf(c.data().acquisitionDate()))
                .param("updated", Jdbc.ts(c.updatedAt()))
                .param("version", c.version())
                .update();
    }

    public Optional<Copy> findCopy(UUID libraryId, UUID id) {
        return jdbc.sql("SELECT * FROM copy WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query(CatalogRepository::mapCopy)
                .optional();
    }

    public List<Copy> copiesChangedSince(UUID libraryId, long since, long upTo, int limit) {
        return jdbc.sql("""
                SELECT * FROM copy WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(CatalogRepository::mapCopy)
                .list();
    }

    /** The copies of a media item that have not been removed. */
    public List<Copy> copiesOf(UUID libraryId, UUID mediaItemId) {
        return jdbc.sql("""
                SELECT * FROM copy WHERE library_id = :lib AND media_item_id = :item AND deleted_at IS NULL
                 ORDER BY created_at
                """)
                .param("lib", libraryId)
                .param("item", mediaItemId)
                .query(CatalogRepository::mapCopy)
                .list();
    }

    // ------------------------------------------------------------------ removal (tombstones, see V3 migration)

    public void markItemRemoved(UUID libraryId, UUID id, java.time.Instant now, long version) {
        jdbc.sql("UPDATE media_item SET deleted_at = :now, updated_at = :now, version = :v WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .param("now", Jdbc.ts(now))
                .param("v", version)
                .update();
    }

    public void markCopyRemoved(UUID libraryId, UUID id, java.time.Instant now, long version) {
        jdbc.sql("UPDATE copy SET deleted_at = :now, updated_at = :now, version = :v WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .param("now", Jdbc.ts(now))
                .param("v", version)
                .update();
    }

    // ------------------------------------------------------------------ history of copies (FR-34, FR-35)

    public void insertEvent(CopyEvent e) {
        jdbc.sql("""
                INSERT INTO copy_event (id, library_id, copy_id, kind, description, occurred_at, version)
                VALUES (:id, :lib, :copy, :kind, :description, :at, :version)
                """)
                .param("id", e.id())
                .param("lib", e.libraryId())
                .param("copy", e.copyId())
                .param("kind", e.kind().name())
                .param("description", e.description())
                .param("at", Jdbc.ts(e.occurredAt()))
                .param("version", e.version())
                .update();
    }

    public List<CopyEvent> eventsChangedSince(UUID libraryId, long since, long upTo, int limit) {
        return jdbc.sql("""
                SELECT * FROM copy_event WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query((rs, n) -> new CopyEvent(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                        rs.getObject("copy_id", UUID.class), CopyEvent.Kind.valueOf(rs.getString("kind")),
                        rs.getString("description"), Jdbc.instant(rs, "occurred_at"), rs.getLong("version")))
                .list();
    }

    // ------------------------------------------------------------------ mapping

    private static MediaItem mapItem(ResultSet rs, int row) throws SQLException {
        MediaItemData d = new MediaItemData(
                MediaKind.valueOf(rs.getString("kind")),
                rs.getString("title"),
                rs.getString("genre"),
                rs.getString("language"),
                (Integer) rs.getObject("release_year"),
                strings(rs.getArray("tags")),
                rs.getString("notes"),
                rs.getInt("low_stock_threshold"),
                rs.getString("isbn"),
                strings(rs.getArray("authors")),
                rs.getString("publisher"),
                (Integer) rs.getObject("page_count"),
                rs.getString("director"),
                rs.getString("studio"),
                (Integer) rs.getObject("runtime_minutes"),
                rs.getString("disc_format"),
                mapMetadata(rs),
                (Integer) rs.getObject("personal_rating"));
        return new MediaItem(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class), d,
                Jdbc.instant(rs, "created_at"), Jdbc.instant(rs, "updated_at"), Jdbc.instant(rs, "deleted_at"),
                rs.getLong("version"));
    }

    private static OnlineMetadata mapMetadata(ResultSet rs) throws SQLException {
        String source = rs.getString("meta_source");
        if (source == null) {
            return null;
        }
        java.math.BigDecimal rating = rs.getBigDecimal("meta_rating");
        Date retrieved = rs.getDate("meta_retrieved_on");
        return new OnlineMetadata(MetadataSource.valueOf(source), rs.getString("meta_synopsis"),
                rs.getString("meta_cover_image"), rating == null ? null : rating.doubleValue(),
                (Integer) rs.getObject("meta_rating_scale", Integer.class),
                (Integer) rs.getObject("meta_rating_count", Integer.class), rs.getString("meta_source_link"),
                retrieved == null ? null : retrieved.toLocalDate());
    }

    private static Copy mapCopy(ResultSet rs, int row) throws SQLException {
        Date acquired = rs.getDate("acquisition_date");
        CopyData d = new CopyData(rs.getString("shelf_location"), Condition.valueOf(rs.getString("condition")),
                acquired == null ? null : acquired.toLocalDate());
        return new Copy(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                rs.getObject("media_item_id", UUID.class), d, CopyStatus.valueOf(rs.getString("status")),
                Jdbc.instant(rs, "created_at"), Jdbc.instant(rs, "updated_at"), Jdbc.instant(rs, "deleted_at"),
                rs.getLong("version"));
    }

    private static List<String> strings(Array array) throws SQLException {
        return array == null ? List.of() : Arrays.asList((String[]) array.getArray());
    }
}
