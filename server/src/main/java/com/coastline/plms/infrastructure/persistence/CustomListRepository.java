package com.coastline.plms.infrastructure.persistence;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.domain.list.CustomList;
import com.coastline.plms.domain.list.ListRules;
import com.coastline.plms.domain.list.ListSort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores custom lists and their entries (tables custom_list, custom_list_entry). */
@Repository
public class CustomListRepository {

    private final JdbcClient jdbc;

    public CustomListRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(CustomList l) {
        jdbc.sql("""
                INSERT INTO custom_list (id, library_id, name, name_key, description, sort_order, created_on,
                    created_at, updated_at, deleted_at, version)
                VALUES (:id, :lib, :name, :key, :description, :sort, :createdOn, :created, :updated, NULL, :version)
                """)
                .param("id", l.id())
                .param("lib", l.libraryId())
                .param("name", l.name())
                .param("key", ListRules.nameKey(l.name()))
                .param("description", l.description())
                .param("sort", l.sortOrder().name())
                .param("createdOn", Date.valueOf(l.createdOn()))
                .param("created", Jdbc.ts(l.createdAt()))
                .param("updated", Jdbc.ts(l.updatedAt()))
                .param("version", l.version())
                .update();
    }

    /** Name, description and sorting; also marks the list as changed when only its entries changed. */
    public void update(CustomList l) {
        jdbc.sql("""
                UPDATE custom_list SET name = :name, name_key = :key, description = :description, sort_order = :sort,
                    updated_at = :updated, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", l.id())
                .param("lib", l.libraryId())
                .param("name", l.name())
                .param("key", ListRules.nameKey(l.name()))
                .param("description", l.description())
                .param("sort", l.sortOrder().name())
                .param("updated", Jdbc.ts(l.updatedAt()))
                .param("version", l.version())
                .update();
    }

    /** FR-57: the list is deleted (a tombstone for the devices); its items stay in the catalog. */
    public void markDeleted(UUID libraryId, UUID id, Instant now, long version) {
        jdbc.sql("DELETE FROM custom_list_entry WHERE list_id = :id").param("id", id).update();
        jdbc.sql("""
                UPDATE custom_list SET deleted_at = :now, updated_at = :now, version = :version
                 WHERE id = :id AND library_id = :lib
                """)
                .param("id", id)
                .param("lib", libraryId)
                .param("now", Jdbc.ts(now))
                .param("version", version)
                .update();
    }

    /** Writes the entries of the list in this order (positions 0, 1, …). */
    public void saveEntries(UUID listId, List<CustomList.Entry> entries) {
        jdbc.sql("DELETE FROM custom_list_entry WHERE list_id = :id").param("id", listId).update();
        for (int i = 0; i < entries.size(); i++) {
            CustomList.Entry e = entries.get(i);
            jdbc.sql("""
                    INSERT INTO custom_list_entry (list_id, media_item_id, position, added_at)
                    VALUES (:list, :item, :position, :added)
                    """)
                    .param("list", listId)
                    .param("item", e.mediaItemId())
                    .param("position", i)
                    .param("added", Jdbc.ts(e.addedAt()))
                    .update();
        }
    }

    public Optional<CustomList> find(UUID libraryId, UUID id) {
        return withEntries(jdbc.sql("SELECT * FROM custom_list WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query(CustomListRepository::map)
                .list()).stream().findFirst();
    }

    /** The name keys of the other lists of the library (FR-55). */
    public Set<String> nameKeys(UUID libraryId, UUID except) {
        return new HashSet<>(jdbc.sql("""
                SELECT name_key FROM custom_list WHERE library_id = :lib AND deleted_at IS NULL AND id <> :except
                """)
                .param("lib", libraryId)
                .param("except", except)
                .query(String.class)
                .list());
    }

    /** The lists that contain the item (FR-16: it is removed from them). */
    public List<UUID> listsWith(UUID libraryId, UUID mediaItemId) {
        return jdbc.sql("""
                SELECT e.list_id FROM custom_list_entry e JOIN custom_list l ON l.id = e.list_id
                 WHERE l.library_id = :lib AND e.media_item_id = :item
                """)
                .param("lib", libraryId)
                .param("item", mediaItemId)
                .query(UUID.class)
                .list();
    }

    public List<CustomList> changedSince(UUID libraryId, long since, long upTo, int limit) {
        return withEntries(jdbc.sql("""
                SELECT * FROM custom_list WHERE library_id = :lib AND version > :since AND version <= :upTo
                 ORDER BY version LIMIT :limit
                """)
                .param("lib", libraryId)
                .param("since", since)
                .param("upTo", upTo)
                .param("limit", limit)
                .query(CustomListRepository::map)
                .list());
    }

    private List<CustomList> withEntries(List<CustomList> lists) {
        if (lists.isEmpty()) {
            return lists;
        }
        Map<UUID, List<CustomList.Entry>> byList = new HashMap<>();
        jdbc.sql("SELECT * FROM custom_list_entry WHERE list_id IN (:ids) ORDER BY position")
                .param("ids", lists.stream().map(CustomList::id).toList())
                .query((rs, row) -> {
                    byList.computeIfAbsent(rs.getObject("list_id", UUID.class), k -> new ArrayList<>())
                            .add(new CustomList.Entry(rs.getObject("media_item_id", UUID.class),
                                    Jdbc.instant(rs, "added_at")));
                    return null;
                })
                .list();
        return lists.stream().map(l -> new CustomList(l.id(), l.libraryId(), l.name(), l.description(), l.sortOrder(),
                l.createdOn(), byList.getOrDefault(l.id(), List.of()), l.createdAt(), l.updatedAt(), l.deletedAt(),
                l.version())).toList();
    }

    private static CustomList map(ResultSet rs, int row) throws SQLException {
        return new CustomList(rs.getObject("id", UUID.class), rs.getObject("library_id", UUID.class),
                rs.getString("name"), rs.getString("description"), ListSort.valueOf(rs.getString("sort_order")),
                rs.getDate("created_on").toLocalDate(), List.of(), Jdbc.instant(rs, "created_at"),
                Jdbc.instant(rs, "updated_at"), Jdbc.instant(rs, "deleted_at"), rs.getLong("version"));
    }
}
