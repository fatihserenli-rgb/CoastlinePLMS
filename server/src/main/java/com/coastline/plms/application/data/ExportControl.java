package com.coastline.plms.application.data;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.catalog.MediaKind;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * UC-19 step 4 (FR-69, NFR-22): the catalog, the patrons and the loans as CSV files (UTF-8, header row), together in
 * one ZIP file. The catalog file has one row per copy and is the format that the import reads (FR-77).
 */
@Service
public class ExportControl {

    /** The columns of the catalog file (FR-69, FR-77). */
    public static final List<String> CATALOG_COLUMNS = List.of("Type", "Title", "Authors", "ISBN", "Publisher", "Year",
            "Pages", "Director", "Studio", "Runtime (minutes)", "Disc format", "Genre", "Language", "Tags", "Notes",
            "Low-stock threshold", "Copy", "Shelf", "Condition", "Acquired", "Status");
    /** Several authors or tags in one field */
    public static final String LIST_SEPARATOR = "; ";

    private final CatalogRepository catalog;
    private final PatronRepository patrons;
    private final LoanRepository loans;

    public ExportControl(CatalogRepository catalog, PatronRepository patrons, LoanRepository loans) {
        this.catalog = catalog;
        this.patrons = patrons;
        this.loans = loans;
    }

    public record CsvFiles(String catalog, String patrons, String loans) {
    }

    @Transactional(readOnly = true)
    public CsvFiles files(UUID libraryId) {
        List<MediaItem> items = catalog.itemsChangedSince(libraryId, 0, Long.MAX_VALUE, Integer.MAX_VALUE).stream()
                .filter(i -> !i.isDeleted())
                .sorted(Comparator.comparing((MediaItem i) -> i.data().title().toLowerCase(java.util.Locale.ROOT)))
                .toList();
        Map<UUID, List<Copy>> copiesOf = catalog.copiesChangedSince(libraryId, 0, Long.MAX_VALUE, Integer.MAX_VALUE)
                .stream()
                .filter(c -> !c.isDeleted())
                .sorted(Comparator.comparing(Copy::createdAt).thenComparing(c -> c.id().toString()))
                .collect(Collectors.groupingBy(Copy::mediaItemId));

        List<List<String>> cat = new ArrayList<>();
        cat.add(CATALOG_COLUMNS);
        Map<UUID, String> titles = new HashMap<>();
        Map<UUID, Integer> numbers = new HashMap<>();
        for (MediaItem item : items) {
            titles.put(item.id(), item.data().title());
            List<Copy> copies = copiesOf.getOrDefault(item.id(), List.of());
            if (copies.isEmpty()) {
                cat.add(catalogRow(item.data(), null, 0));
            }
            for (int n = 0; n < copies.size(); n++) {
                numbers.put(copies.get(n).id(), n + 1);
                cat.add(catalogRow(item.data(), copies.get(n), n + 1));
            }
        }

        List<Patron> all = patrons.changedSince(libraryId, 0, Long.MAX_VALUE, Integer.MAX_VALUE).stream()
                .sorted(Comparator.comparing(p -> p.data().name().toLowerCase(java.util.Locale.ROOT)))
                .toList();
        Map<UUID, String> names = new HashMap<>();
        List<List<String>> pat = new ArrayList<>();
        pat.add(List.of("Name", "E-mail", "Phone", "Status", "Registered"));
        for (Patron p : all) {
            names.put(p.id(), p.data().name());
            pat.add(List.of(p.data().name(), nz(p.data().email()), nz(p.data().phone()), label(p.status().name()),
                    p.registrationDate().toString()));
        }

        List<List<String>> lo = new ArrayList<>();
        lo.add(List.of("Title", "Copy", "Patron", "Loan date", "Due date", "Returned", "Renewals", "Status"));
        loans.changedSince(libraryId, 0, Long.MAX_VALUE, Integer.MAX_VALUE).stream()
                .filter(c -> !c.cancelled())
                .map(LoanRepository.Changed::loan)
                .sorted(Comparator.comparing(com.coastline.plms.domain.loan.Loan::loanDate).reversed())
                .forEach(l -> lo.add(List.of(titles.getOrDefault(l.mediaItemId(), "(removed item)"),
                        numbers.containsKey(l.copyId()) ? String.valueOf(numbers.get(l.copyId())) : "",
                        names.getOrDefault(l.patronId(), ""), l.loanDate().toString(), l.dueDate().toString(),
                        l.returnDate() == null ? "" : l.returnDate().toString(), String.valueOf(l.renewalCount()),
                        l.isActive() ? "On loan" : l.lost() ? "Lost" : "Returned")));
        return new CsvFiles(Csv.write(cat), Csv.write(pat), Csv.write(lo));
    }

    /** The three files in one ZIP file. */
    public byte[] zip(UUID libraryId) {
        CsvFiles f = files(libraryId);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
            for (var e : Map.of("catalog.csv", f.catalog(), "patrons.csv", f.patrons(), "loans.csv", f.loans())
                    .entrySet()) {
                z.putNextEntry(new ZipEntry(e.getKey()));
                z.write(e.getValue().getBytes(StandardCharsets.UTF_8));
                z.closeEntry();
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }

    private static List<String> catalogRow(MediaItemData d, Copy c, int number) {
        boolean book = d.kind() == MediaKind.BOOK;
        List<String> r = new ArrayList<>();
        r.add(book ? "Book" : "DVD");
        r.add(d.title());
        r.add(book ? String.join(LIST_SEPARATOR, d.authors()) : "");
        r.add(nz(d.isbn()));
        r.add(nz(d.publisher()));
        r.add(d.year() == null ? "" : d.year().toString());
        r.add(d.pageCount() == null ? "" : d.pageCount().toString());
        r.add(nz(d.director()));
        r.add(nz(d.studio()));
        r.add(d.runtimeMinutes() == null ? "" : d.runtimeMinutes().toString());
        r.add(nz(d.discFormat()));
        r.add(nz(d.genre()));
        r.add(nz(d.language()));
        r.add(String.join(LIST_SEPARATOR, d.tags()));
        r.add(nz(d.notes()));
        r.add(d.lowStockThreshold() == null || d.lowStockThreshold() == 0 ? "" : d.lowStockThreshold().toString());
        r.add(c == null ? "" : String.valueOf(number));
        r.add(c == null ? "" : nz(c.data().shelfLocation()));
        r.add(c == null ? "" : CatalogControl.label(c.data().condition()));
        r.add(c == null || c.data().acquisitionDate() == null ? "" : c.data().acquisitionDate().toString());
        r.add(c == null ? "" : status(c.status()));
        return r;
    }

    private static String status(CopyStatus s) {
        return switch (s) {
            case AVAILABLE -> "Available";
            case ON_LOAN -> "On loan";
            case HELD -> "Held";
            case LOST -> "Lost";
        };
    }

    private static String label(String enumName) {
        return enumName.charAt(0) + enumName.substring(1).toLowerCase(java.util.Locale.ROOT);
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
