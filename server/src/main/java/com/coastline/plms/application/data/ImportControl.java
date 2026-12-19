package com.coastline.plms.application.data;

import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.sync.SyncControl;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.CatalogRules;
import com.coastline.plms.domain.catalog.Condition;
import com.coastline.plms.domain.catalog.CopyData;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.catalog.MediaKind;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import org.springframework.stereotype.Service;

/**
 * UC-19 step 5 (FR-77): imports the media items and copies of a CSV file in the format of the catalog export (FR-69)
 * and lists the rows that could not be imported. One row is one copy; rows with the same item data (type, title,
 * creator, ISBN) are copies of one item. An item that is already in the catalog is not imported again, so that
 * importing an export twice does not double the catalog. The status of the copies is not imported: new copies are
 * Available (FR-12).
 */
@Service
public class ImportControl {

    public static final int MAX_ROWS = 5000;

    private final SyncControl sync;
    private final CatalogControl catalogControl;
    private final CatalogRepository catalog;

    public ImportControl(SyncControl sync, CatalogControl catalogControl, CatalogRepository catalog) {
        this.sync = sync;
        this.catalogControl = catalogControl;
        this.catalog = catalog;
    }

    /** A row that was not imported: its number in the file (the header is row 1) and why. */
    public record RowProblem(int row, String title, String message) {
    }

    public record ImportResult(int items, int copies, int rows, List<RowProblem> problems) {
    }

    private record Row(int number, Map<String, String> values) {

        String get(String column) {
            String v = values.get(column);
            return v == null || v.isBlank() ? null : v.trim();
        }
    }

    public ImportResult importCatalog(CurrentUser user, String text) {
        List<List<String>> table = Csv.parse(text == null ? "" : text);
        if (table.isEmpty()) {
            throw notACatalog();
        }
        List<String> header = table.get(0).stream().map(String::trim).toList();
        if (!header.contains("Type") || !header.contains("Title")) {
            throw notACatalog();
        }
        if (table.size() - 1 > MAX_ROWS) {
            throw new DomainException(ErrorCode.VALIDATION,
                    "The file has more than " + MAX_ROWS + " rows.", "Split it into several files.");
        }
        List<RowProblem> problems = new ArrayList<>();
        Map<String, List<Row>> groups = new LinkedHashMap<>();
        Map<String, MediaItemData> data = new HashMap<>();
        int rows = 0;
        for (int i = 1; i < table.size(); i++) {
            List<String> cells = table.get(i);
            if (cells.stream().allMatch(String::isBlank)) {
                continue; // empty line
            }
            rows++;
            Map<String, String> values = new HashMap<>();
            for (int c = 0; c < header.size() && c < cells.size(); c++) {
                values.put(header.get(c), cells.get(c));
            }
            Row row = new Row(i + 1, values);
            try {
                MediaItemData d = CatalogRules.clean(itemData(row));
                String key = key(d);
                groups.computeIfAbsent(key, k -> new ArrayList<>()).add(row);
                data.putIfAbsent(key, d);
            } catch (DomainException e) {
                problems.add(new RowProblem(row.number(), row.get("Title"), e.getMessage()));
            }
        }
        int totalRows = rows;
        return sync.change(user.libraryId(), user, ctx -> {
            Set<String> existing = existingKeys(user.libraryId());
            int items = 0;
            int copies = 0;
            LocalDate today = LocalDate.ofInstant(ctx.now(), CatalogControl.ZONE);
            for (var g : groups.entrySet()) {
                MediaItemData d = data.get(g.getKey());
                if (existing.contains(g.getKey()) || (d.isbn() != null && existing.contains(isbnKey(d)))) {
                    for (Row r : g.getValue()) {
                        problems.add(new RowProblem(r.number(), d.title(),
                                "“" + d.title() + "” is already in the catalog; it was not imported again."));
                    }
                    continue;
                }
                List<CopyData> copyData = new ArrayList<>();
                for (Row r : g.getValue()) {
                    try {
                        CopyData c = copyData(r);
                        if (c != null) {
                            copyData.add(CatalogRules.clean(c, today));
                        }
                    } catch (DomainException e) {
                        problems.add(new RowProblem(r.number(), d.title(), e.getMessage()));
                    }
                }
                UUID itemId = UUID.randomUUID();
                catalogControl.addMediaItem(ctx, itemId, d, null, null);
                items++;
                for (CopyData c : copyData) {
                    catalogControl.addCopy(ctx, UUID.randomUUID(), itemId, c);
                    copies++;
                }
                existing.add(g.getKey());
                if (d.isbn() != null) {
                    existing.add(isbnKey(d));
                }
            }
            problems.sort((a, b) -> Integer.compare(a.row(), b.row()));
            return new ImportResult(items, copies, totalRows, problems);
        });
    }

    private static MediaItemData itemData(Row r) {
        String type = r.get("Type");
        MediaKind kind;
        if (type == null) {
            throw problem("The type is missing; it must be Book or DVD.");
        } else if (type.equalsIgnoreCase("Book")) {
            kind = MediaKind.BOOK;
        } else if (type.equalsIgnoreCase("DVD")) {
            kind = MediaKind.DVD;
        } else {
            throw problem("The type “" + type + "” is unknown; it must be Book or DVD.");
        }
        boolean book = kind == MediaKind.BOOK;
        return new MediaItemData(kind, r.get("Title"), r.get("Genre"), r.get("Language"), number(r, "Year"),
                list(r.get("Tags")), r.get("Notes"), number(r, "Low-stock threshold"), book ? r.get("ISBN") : null,
                book ? list(r.get("Authors")) : List.of(), book ? r.get("Publisher") : null,
                book ? number(r, "Pages") : null, book ? null : r.get("Director"), book ? null : r.get("Studio"),
                book ? null : number(r, "Runtime (minutes)"), book ? null : r.get("Disc format"), null, null);
    }

    /** The copy of the row; null if the row has no copy (all copy columns empty). */
    private static CopyData copyData(Row r) {
        String shelf = r.get("Shelf");
        String condition = r.get("Condition");
        String acquired = r.get("Acquired");
        if (shelf == null && condition == null && acquired == null && r.get("Copy") == null) {
            return null;
        }
        Condition c = Condition.GOOD;
        if (condition != null) {
            c = Arrays.stream(Condition.values()).filter(x -> x.name().equalsIgnoreCase(condition)).findFirst()
                    .orElseThrow(() -> problem("The condition “" + condition
                            + "” is unknown; it must be New, Good, Worn or Damaged."));
        }
        LocalDate date = null;
        if (acquired != null) {
            try {
                date = LocalDate.parse(acquired);
            } catch (DateTimeParseException e) {
                throw problem("The acquisition date “" + acquired + "” is not a date like 2026-11-12.");
            }
        }
        return new CopyData(shelf, c, date);
    }

    private static Integer number(Row r, String column) {
        String v = r.get(column);
        if (v == null) {
            return null;
        }
        try {
            return Integer.valueOf(v);
        } catch (NumberFormatException e) {
            throw problem("“" + v + "” in the column " + column + " is not a whole number.");
        }
    }

    private static List<String> list(String v) {
        if (v == null) {
            return List.of();
        }
        return Arrays.stream(v.split("[;|]")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    /** The same item: type, title and creator without case and accents (FR-13), or the ISBN. */
    private static String key(MediaItemData d) {
        String creator = d.kind() == MediaKind.BOOK ? String.join(",", d.authors()) : String.valueOf(d.director());
        return d.kind() + "|" + fold(d.title()) + "|" + fold(creator);
    }

    private static String isbnKey(MediaItemData d) {
        return "ISBN|" + d.isbn();
    }

    private Set<String> existingKeys(UUID libraryId) {
        Set<String> keys = new HashSet<>();
        for (MediaItem i : catalog.itemsChangedSince(libraryId, 0, Long.MAX_VALUE, Integer.MAX_VALUE)) {
            if (!i.isDeleted()) {
                keys.add(key(i.data()));
                if (i.data().isbn() != null) {
                    keys.add(isbnKey(i.data()));
                }
            }
        }
        return keys;
    }

    static String fold(String s) {
        return Normalizer.normalize(s == null ? "" : s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .replace('ı', 'i')
                .replaceAll("\\s+", " ")
                .trim();
    }

    private static DomainException problem(String message) {
        return new DomainException(ErrorCode.VALIDATION, message, "Correct the row and import the file again.");
    }

    private static DomainException notACatalog() {
        return new DomainException(ErrorCode.VALIDATION, "The file is not a catalog in the PLMS CSV format.",
                "It needs at least the columns Type and Title in the first row. Export the catalog once to see the "
                        + "format.");
    }
}
