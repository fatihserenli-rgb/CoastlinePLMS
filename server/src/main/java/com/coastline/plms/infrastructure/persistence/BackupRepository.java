package com.coastline.plms.infrastructure.persistence;

import java.sql.Array;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Reads and replaces all data of a library (FR-67, FR-68) and stores the automatic backups (NFR-7).
 * <p>
 * The rows are written as JSON objects of texts (column → text, lists as arrays of texts), so that a backup file is the
 * same text again when it is read and written; the database converts the texts back to its types when a backup is
 * restored. The ids are kept; the library id and the synchronisation versions are given by the restore.
 */
@Repository
public class BackupRepository {

    /** A table of the library data and how its rows of a library are found. */
    record Table(String name, String rowsOf) {
    }

    /** In the order in which they are restored (rows refer only to tables before them). */
    static final List<Table> TABLES = List.of(
            new Table("patron", "library_id = :lib"),
            new Table("media_item", "library_id = :lib"),
            new Table("copy", "library_id = :lib"),
            new Table("copy_event", "library_id = :lib"),
            new Table("loan", "library_id = :lib"),
            new Table("fine", "library_id = :lib"),
            new Table("payment", "library_id = :lib"),
            new Table("reservation", "library_id = :lib"),
            new Table("notification", "library_id = :lib"),
            new Table("custom_list", "library_id = :lib"),
            new Table("custom_list_entry", "list_id IN (SELECT id FROM custom_list WHERE library_id = :lib)"),
            new Table("progress", "library_id = :lib"),
            new Table("progress_session",
                    "media_item_id IN (SELECT media_item_id FROM progress WHERE library_id = :lib)"));

    /** Settings of the library that belong to its data (not the API keys and not the developer clock). */
    static final List<String> LIBRARY_SETTINGS = List.of("name", "email_reminders", "reading_reminders");

    private final JdbcClient jdbc;
    /** table → column → type name of PostgreSQL (udt_name, e.g. "uuid", "timestamptz", "_varchar") */
    private final Map<String, Map<String, String>> columns = new ConcurrentHashMap<>();

    public BackupRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private Map<String, String> columnsOf(String table) {
        return columns.computeIfAbsent(table, t -> {
            Map<String, String> m = new LinkedHashMap<>();
            jdbc.sql("""
                    SELECT column_name, udt_name FROM information_schema.columns
                     WHERE table_schema = current_schema() AND table_name = :t ORDER BY ordinal_position
                    """)
                    .param("t", t)
                    .query((rs, row) -> m.put(rs.getString(1), rs.getString(2)))
                    .list();
            return m;
        });
    }

    // ------------------------------------------------------------------ reading (FR-67)

    /** All data of the library: {"library": {...}, "library_policy": {...}, "<table>": [rows], ...}. */
    public ObjectNode dump(UUID libraryId) {
        ObjectNode data = JsonNodeFactory.instance.objectNode();
        Map<String, Object> library = jdbc.sql("SELECT * FROM library WHERE id = :lib").param("lib", libraryId)
                .query().singleRow();
        ObjectNode settings = data.putObject("library");
        LIBRARY_SETTINGS.forEach(c -> put(settings, c, library.get(c)));
        Map<String, Object> policy = jdbc.sql("SELECT * FROM library_policy WHERE library_id = :lib")
                .param("lib", libraryId).query().singleRow();
        ObjectNode p = data.putObject("library_policy");
        policy.forEach((c, v) -> {
            if (!c.equals("library_id") && !c.equals("version") && !c.equals("updated_at")) {
                put(p, c, v);
            }
        });
        for (Table t : TABLES) {
            ArrayNode rows = data.putArray(t.name());
            String order = columnsOf(t.name()).containsKey("version") ? " ORDER BY version" : "";
            for (Map<String, Object> row : jdbc.sql("SELECT * FROM " + t.name() + " WHERE " + t.rowsOf() + order)
                    .param("lib", libraryId).query().listOfRows()) {
                ObjectNode o = rows.addObject();
                row.forEach((c, v) -> {
                    if (!c.equals("library_id") && !c.equals("version")) {
                        put(o, c, v);
                    }
                });
            }
        }
        return data;
    }

    private static void put(ObjectNode o, String column, Object value) {
        if (value == null) {
            o.putNull(column);
        } else if (value instanceof Array a) {
            ArrayNode arr = o.putArray(column);
            try {
                for (Object e : (Object[]) a.getArray()) {
                    arr.add(e == null ? null : String.valueOf(e));
                }
            } catch (SQLException e) {
                throw new IllegalStateException(e);
            }
        } else if (value instanceof Timestamp ts) {
            o.put(column, ts.toInstant().toString());
        } else {
            o.put(column, String.valueOf(value));
        }
    }

    // ------------------------------------------------------------------ replacing (FR-68)

    /**
     * Replaces all data of the library with {@code data} (see {@link #dump}). Runs in the transaction of the caller: if
     * a row cannot be written, the caller's transaction is rolled back and the current data stays (NFR-5).
     *
     * @param versions the synchronisation versions of the restored rows
     * @return the number of restored rows per table
     */
    public Map<String, Integer> replace(UUID libraryId, JsonNode data, Instant now, LongSupplier versions) {
        for (int i = TABLES.size() - 1; i >= 0; i--) {
            Table t = TABLES.get(i);
            jdbc.sql("DELETE FROM " + t.name() + " WHERE " + t.rowsOf()).param("lib", libraryId).update();
        }
        JsonNode settings = data.path("library");
        if (settings.isObject()) {
            update("library", settings, LIBRARY_SETTINGS, "id = :lib", libraryId, null, null);
        }
        JsonNode policy = data.path("library_policy");
        if (!policy.isObject()) {
            throw invalid();
        }
        List<String> policyColumns = new ArrayList<>(columnsOf("library_policy").keySet());
        policyColumns.removeAll(List.of("library_id", "version", "updated_at"));
        update("library_policy", policy, policyColumns, "library_id = :lib", libraryId, now, versions.getAsLong());

        Map<String, Integer> counts = new LinkedHashMap<>();
        for (Table t : TABLES) {
            JsonNode rows = data.path(t.name());
            if (rows.isMissingNode() || rows.isNull()) {
                counts.put(t.name(), 0);
                continue;
            }
            if (!rows.isArray()) {
                throw invalid();
            }
            for (JsonNode row : rows) {
                insert(t.name(), row, libraryId, versions);
            }
            counts.put(t.name(), rows.size());
        }
        return counts;
    }

    private void insert(String table, JsonNode row, UUID libraryId, LongSupplier versions) {
        if (!row.isObject()) {
            throw invalid();
        }
        Map<String, String> types = columnsOf(table);
        List<String> names = new ArrayList<>();
        List<String> values = new ArrayList<>();
        Map<String, Object> params = new LinkedHashMap<>();
        Iterator<Map.Entry<String, JsonNode>> it = row.properties().iterator();
        while (it.hasNext()) {
            Map.Entry<String, JsonNode> e = it.next();
            String type = types.get(e.getKey());
            if (type == null || e.getKey().equals("library_id") || e.getKey().equals("version")) {
                throw invalid(); // a column this version of PLMS does not know
            }
            String param = "p" + names.size();
            names.add(e.getKey());
            values.add("CAST(:" + param + " AS " + type + ")");
            params.put(param, text(e.getValue()));
        }
        if (types.containsKey("library_id")) {
            names.add("library_id");
            values.add(":lib");
            params.put("lib", libraryId);
        }
        if (types.containsKey("version")) {
            names.add("version");
            values.add(":version");
            params.put("version", versions.getAsLong());
        }
        jdbc.sql("INSERT INTO " + table + " (" + String.join(", ", names) + ") VALUES (" + String.join(", ", values)
                + ")").params(params).update();
    }

    private void update(String table, JsonNode row, List<String> allowed, String where, UUID libraryId, Instant now,
            Long version) {
        Map<String, String> types = columnsOf(table);
        List<String> sets = new ArrayList<>();
        Map<String, Object> params = new LinkedHashMap<>();
        for (String c : allowed) {
            if (!row.has(c)) {
                continue;
            }
            String param = "p" + sets.size();
            sets.add(c + " = CAST(:" + param + " AS " + types.get(c) + ")");
            params.put(param, text(row.get(c)));
        }
        if (now != null) {
            sets.add("updated_at = :now");
            params.put("now", Jdbc.ts(now));
        }
        if (version != null) {
            sets.add("version = :version");
            params.put("version", version);
        }
        if (sets.isEmpty()) {
            return;
        }
        params.put("lib", libraryId);
        jdbc.sql("UPDATE " + table + " SET " + String.join(", ", sets) + " WHERE " + where).params(params).update();
    }

    /** The text of a value; a list as an array literal of PostgreSQL ({"a","b"}). */
    private static String text(JsonNode v) {
        if (v == null || v.isNull()) {
            return null;
        }
        if (v.isArray()) {
            List<String> items = new ArrayList<>();
            for (JsonNode e : v) {
                items.add(e.isNull() ? "NULL"
                        : "\"" + e.asString().replace("\\", "\\\\").replace("\"", "\\\"") + "\"");
            }
            return "{" + String.join(",", items) + "}";
        }
        if (v.isObject()) {
            throw invalid();
        }
        return v.asString();
    }

    private static DomainException invalid() {
        return new DomainException(ErrorCode.VALIDATION, "The backup file is damaged: its data could not be restored.",
                "Choose another backup, e.g. one of the automatic backups. Your current data was not changed.");
    }

    // ------------------------------------------------------------------ automatic backups (NFR-7)

    public record AutoBackup(UUID id, Instant createdAt, String reason, int sizeBytes) {
    }

    public void insertAuto(UUID id, UUID libraryId, Instant createdAt, String reason, byte[] gzipped) {
        jdbc.sql("""
                INSERT INTO auto_backup (id, library_id, created_at, reason, size_bytes, content)
                VALUES (:id, :lib, :created, :reason, :size, :content)
                """)
                .param("id", id)
                .param("lib", libraryId)
                .param("created", Jdbc.ts(createdAt))
                .param("reason", reason)
                .param("size", gzipped.length)
                .param("content", gzipped)
                .update();
    }

    /** NFR-7: only the {@code keep} newest backups of the library stay. */
    public void keepNewest(UUID libraryId, int keep) {
        jdbc.sql("""
                DELETE FROM auto_backup WHERE library_id = :lib AND id NOT IN (
                    SELECT id FROM auto_backup WHERE library_id = :lib ORDER BY created_at DESC, id LIMIT :keep)
                """)
                .param("lib", libraryId)
                .param("keep", keep)
                .update();
    }

    public List<AutoBackup> autoBackups(UUID libraryId) {
        return jdbc.sql("""
                SELECT id, created_at, reason, size_bytes FROM auto_backup WHERE library_id = :lib
                 ORDER BY created_at DESC
                """)
                .param("lib", libraryId)
                .query((rs, row) -> new AutoBackup(rs.getObject("id", UUID.class), Jdbc.instant(rs, "created_at"),
                        rs.getString("reason"), rs.getInt("size_bytes")))
                .list();
    }

    public Optional<byte[]> autoBackupContent(UUID libraryId, UUID id) {
        return jdbc.sql("SELECT content FROM auto_backup WHERE id = :id AND library_id = :lib")
                .param("id", id)
                .param("lib", libraryId)
                .query((rs, row) -> rs.getBytes(1))
                .optional();
    }

    /** The time of the newest daily backup of the library (null: none yet). */
    public Instant lastDailyBackup(UUID libraryId) {
        return jdbc.sql("""
                SELECT created_at FROM auto_backup WHERE library_id = :lib AND reason = 'DAILY'
                 ORDER BY created_at DESC LIMIT 1
                """)
                .param("lib", libraryId)
                .query((rs, row) -> Jdbc.instant(rs, "created_at"))
                .optional()
                .orElse(null);
    }
}
