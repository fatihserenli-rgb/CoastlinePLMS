package com.coastline.plms.application.catalog;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.list.ListControl;
import com.coastline.plms.application.notification.NotificationCenter;
import com.coastline.plms.application.notification.NotificationCenter.Subject;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.EditConflicts;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.CatalogRules;
import com.coastline.plms.domain.catalog.Condition;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyData;
import com.coastline.plms.domain.catalog.CopyEvent;
import com.coastline.plms.domain.catalog.CopyRules;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.notification.NotificationRules;
import com.coastline.plms.domain.notification.NotificationType;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.ReservationRepository;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Control object CatalogControl of the analysis model: adding, changing and removing media items and copies
 * (UC-3 Add Media Item, UC-5 Update or Remove Media Item; FR-9 – FR-12, FR-15 – FR-17, FR-34). Called by the
 * command handlers inside the transaction of SyncControl. Every change of a copy is recorded in its history.
 */
@Service
public class CatalogControl {

    /** Dates such as "today" are taken in the time zone of the users (dates are shown as DD.MM.YYYY, NFR-4). */
    public static final ZoneId ZONE = LibraryClock.ZONE;

    private static final Set<String> ITEM_FIELDS = Set.of("title", "genre", "language", "year", "tags", "notes",
            "lowStockThreshold", "isbn", "authors", "publisher", "pageCount", "director", "studio", "runtimeMinutes",
            "discFormat", "onlineMetadata", "personalRating");
    private static final Set<String> COPY_FIELDS = Set.of("shelfLocation", "condition", "acquisitionDate");

    private final CatalogRepository catalog;
    private final ReservationRepository reservations;
    private final NotificationCenter notifications;
    private final ListControl lists;
    private final ObjectMapper json;

    public CatalogControl(CatalogRepository catalog, ReservationRepository reservations,
            NotificationCenter notifications, ListControl lists, ObjectMapper json) {
        this.catalog = catalog;
        this.reservations = reservations;
        this.notifications = notifications;
        this.lists = lists;
        this.json = json;
    }

    /**
     * Holds a copy that has become free for the first patron in the reservation queue of its item (FR-31, FR-38;
     * implemented by the reservations, step 8).
     */
    @FunctionalInterface
    public interface HoldFinder {

        /** @return e.g. "held for Zeynep Arslan until 22.11.2026", or empty if nobody is waiting */
        Optional<String> holdForNext(CommandContext ctx, Copy copy);
    }

    // ------------------------------------------------------------------ media items

    /** FR-10, FR-11 (and FR-12 for the first copy, UC-3 step 6). */
    public void addMediaItem(CommandContext ctx, UUID id, MediaItemData data, UUID firstCopyId, CopyData firstCopy) {
        if (catalog.findItem(ctx.libraryId(), id).isPresent()) {
            return; // created already (the device sent the same item twice)
        }
        MediaItemData clean = CatalogRules.clean(data);
        MediaItem item = new MediaItem(id, ctx.libraryId(), clean, ctx.now(), ctx.now(), null, ctx.nextVersion());
        catalog.insertItem(item);
        if (firstCopy != null) {
            addCopy(ctx, firstCopyId, id, firstCopy);
        }
    }

    /**
     * FR-15: applies only the fields that were changed on the device, so that changes of different fields made on
     * two devices do not overwrite each other. (Conflicting changes of the same field: step 13, FR-81.)
     */
    public void updateMediaItem(CommandContext ctx, UUID id, JsonNode changes) {
        updateMediaItem(ctx, id, changes, null);
    }

    /** FR-81: {@code before} = the values the device saw; a field changed differently on another device conflicts. */
    public void updateMediaItem(CommandContext ctx, UUID id, JsonNode changes, JsonNode before) {
        MediaItem item = requireItem(ctx, id);
        ObjectNode merged = (ObjectNode) json.valueToTree(item.data());
        EditConflicts.check("“" + item.data().title() + "”", merged, changes, before, ITEM_FIELDS);
        copyFields(changes, merged, ITEM_FIELDS);
        MediaItemData clean = CatalogRules.clean(json.treeToValue(merged, MediaItemData.class));
        catalog.updateItem(new MediaItem(id, ctx.libraryId(), clean, item.createdAt(), ctx.now(), null,
                ctx.nextVersion()));
    }

    /**
     * FR-16, FR-17: removes the media item with all its copies, unless a copy is on loan or held or patrons are
     * waiting for it (step 8); it also leaves all custom lists (step 11).
     */
    public void removeMediaItem(CommandContext ctx, UUID id) {
        MediaItem item = catalog.findItem(ctx.libraryId(), id).orElseThrow(() -> notFound("item"));
        if (item.isDeleted()) {
            return; // removed already
        }
        List<Copy> copies = catalog.copiesOf(ctx.libraryId(), id);
        CopyRules.checkRemovable(item, copies, reservations.openFor(ctx.libraryId(), id).size());
        for (Copy c : copies) {
            removeCopyUnchecked(ctx, c);
        }
        lists.removeEverywhere(ctx, id);
        catalog.markItemRemoved(ctx.libraryId(), id, ctx.now(), ctx.nextVersion());
    }

    // ------------------------------------------------------------------ copies

    /** FR-12: a new copy is Available. */
    public void addCopy(CommandContext ctx, UUID copyId, UUID mediaItemId, CopyData data) {
        if (catalog.findCopy(ctx.libraryId(), copyId).isPresent()) {
            return;
        }
        requireItem(ctx, mediaItemId);
        CopyData clean = CatalogRules.clean(data, today(ctx));
        catalog.insertCopy(new Copy(copyId, ctx.libraryId(), mediaItemId, clean, CopyStatus.AVAILABLE, ctx.now(),
                ctx.now(), null, ctx.nextVersion()));
        event(ctx, copyId, CopyEvent.Kind.ADDED, "Added to the catalog"
                + (clean.shelfLocation() == null ? "" : " on shelf " + clean.shelfLocation())
                + " in condition " + label(clean.condition()));
    }

    /** FR-15 for a copy: shelf location, condition and acquisition date. A damaged copy is recorded (FR-34). */
    public void updateCopy(CommandContext ctx, UUID copyId, JsonNode changes) {
        updateCopy(ctx, copyId, changes, null);
    }

    public void updateCopy(CommandContext ctx, UUID copyId, JsonNode changes, JsonNode before) {
        Copy copy = requireCopy(ctx, copyId);
        ObjectNode merged = (ObjectNode) json.valueToTree(copy.data());
        EditConflicts.check("A copy of “" + catalog.findItem(ctx.libraryId(), copy.mediaItemId())
                .map(i -> i.data().title()).orElse("the item") + "”", merged, changes, before, COPY_FIELDS);
        copyFields(changes, merged, COPY_FIELDS);
        CopyData clean = CatalogRules.clean(json.treeToValue(merged, CopyData.class), today(ctx));
        catalog.updateCopy(new Copy(copyId, ctx.libraryId(), copy.mediaItemId(), clean, copy.status(),
                copy.createdAt(), ctx.now(), null, ctx.nextVersion()));

        List<String> what = new ArrayList<>();
        if (clean.condition() != copy.data().condition()) {
            what.add("condition " + label(copy.data().condition()) + " → " + label(clean.condition()));
        }
        if (!Objects.equals(clean.shelfLocation(), copy.data().shelfLocation())) {
            what.add("shelf " + orDash(copy.data().shelfLocation()) + " → " + orDash(clean.shelfLocation()));
        }
        if (!Objects.equals(clean.acquisitionDate(), copy.data().acquisitionDate())) {
            what.add("acquisition date changed");
        }
        if (!what.isEmpty()) {
            event(ctx, copyId, CopyEvent.Kind.CHANGED, capitalise(String.join(", ", what)));
        }
    }

    /** FR-16, FR-17 for one copy. */
    public void removeCopy(CommandContext ctx, UUID copyId) {
        Copy copy = catalog.findCopy(ctx.libraryId(), copyId).orElseThrow(() -> notFound("copy"));
        if (copy.isDeleted()) {
            return;
        }
        CopyRules.checkRemovable(copy);
        removeCopyUnchecked(ctx, copy);
        if (copy.status() == CopyStatus.AVAILABLE) {
            checkLowStock(ctx, copy.mediaItemId());
        }
    }

    /** FR-34: the copy cannot be found any more. */
    public void markCopyLost(CommandContext ctx, UUID copyId) {
        Copy copy = requireCopy(ctx, copyId);
        if (copy.status() == CopyStatus.LOST) {
            return; // the device sent it twice
        }
        CopyRules.checkCanMarkLost(copy);
        setStatus(ctx, copy, CopyStatus.LOST);
        event(ctx, copyId, CopyEvent.Kind.LOST, "Recorded as lost");
        checkLowStock(ctx, copy.mediaItemId());
    }

    /**
     * Figure 3.13: a lost copy was found again. Roadmap decision 7: like a return – Held for the first patron in the
     * reservation queue, otherwise Available.
     */
    public void markCopyFound(CommandContext ctx, UUID copyId, HoldFinder holds) {
        Copy copy = requireCopy(ctx, copyId);
        if (copy.status() == CopyStatus.AVAILABLE) {
            return; // the device sent it twice
        }
        CopyRules.checkCanMarkFound(copy);
        Optional<String> held = holds.holdForNext(ctx, copy);
        changeForLoan(ctx, copy, held.isPresent() ? CopyStatus.HELD : CopyStatus.AVAILABLE, copy.data().condition(),
                CopyEvent.Kind.FOUND, "Found again, " + held.orElse("available"));
    }

    // ------------------------------------------------------------------ lending (step 7)

    /**
     * A copy changes because of a loan: lent (FR-29), returned (FR-31), lost during the loan or returned damaged
     * (FR-34). The change is recorded in the history of the copy (FR-35).
     */
    public Copy changeForLoan(CommandContext ctx, Copy copy, CopyStatus status, Condition condition,
            CopyEvent.Kind kind, String description) {
        CopyData data = new CopyData(copy.data().shelfLocation(), condition, copy.data().acquisitionDate());
        Copy changed = new Copy(copy.id(), ctx.libraryId(), copy.mediaItemId(), data, status, copy.createdAt(),
                ctx.now(), null, ctx.nextVersion());
        catalog.updateCopy(changed);
        event(ctx, copy.id(), kind, description);
        if (copy.status() == CopyStatus.AVAILABLE && status != CopyStatus.AVAILABLE) {
            checkLowStock(ctx, copy.mediaItemId()); // UC-7 6a
        }
        return changed;
    }

    /**
     * FR-47: one copy less is Available – if the number has just fallen below the low-stock threshold of the item, a
     * low-stock notification is issued.
     */
    private void checkLowStock(CommandContext ctx, UUID mediaItemId) {
        catalog.findItem(ctx.libraryId(), mediaItemId).filter(m -> !m.isDeleted()).ifPresent(item -> {
            Integer threshold = item.data().lowStockThreshold();
            int available = (int) catalog.copiesOf(ctx.libraryId(), mediaItemId).stream()
                    .filter(c -> c.status() == CopyStatus.AVAILABLE).count();
            if (threshold != null && NotificationRules.fellBelowThreshold(available + 1, available, threshold)) {
                notifications.issue(ctx, NotificationType.LOW_STOCK, "LOW_STOCK:" + mediaItemId + ":" + UUID.randomUUID(),
                        NotificationRules.lowStock(item.data().title(), available, threshold),
                        new Subject(null, null, mediaItemId, null));
            }
        });
    }

    /** A change of the status of a copy because of a reservation (held, hold ended), recorded in its history. */
    public Copy changeStatus(CommandContext ctx, Copy copy, CopyStatus status, CopyEvent.Kind kind,
            String description) {
        return changeForLoan(ctx, copy, status, copy.data().condition(), kind, description);
    }

    /** An entry in the history of a copy that does not change the copy itself (e.g. a renewal, FR-35). */
    public void recordEvent(CommandContext ctx, UUID copyId, CopyEvent.Kind kind, String description) {
        event(ctx, copyId, kind, description);
    }

    /** "Dune (copy 1)": the title with the number of the copy as the devices show it (order of addition). */
    public String copyLabel(UUID libraryId, UUID mediaItemId, UUID copyId) {
        String title = catalog.findItem(libraryId, mediaItemId).map(m -> m.data().title()).orElse("?");
        List<Copy> copies = catalog.copiesOf(libraryId, mediaItemId);
        for (int i = 0; i < copies.size(); i++) {
            if (copies.get(i).id().equals(copyId)) {
                return title + " (copy " + (i + 1) + ")";
            }
        }
        return title;
    }

    // ------------------------------------------------------------------ helpers

    private void removeCopyUnchecked(CommandContext ctx, Copy copy) {
        event(ctx, copy.id(), CopyEvent.Kind.REMOVED, "Removed from the catalog");
        catalog.markCopyRemoved(ctx.libraryId(), copy.id(), ctx.now(), ctx.nextVersion());
    }

    private void setStatus(CommandContext ctx, Copy copy, CopyStatus status) {
        catalog.updateCopy(new Copy(copy.id(), ctx.libraryId(), copy.mediaItemId(), copy.data(), status,
                copy.createdAt(), ctx.now(), null, ctx.nextVersion()));
    }

    private void event(CommandContext ctx, UUID copyId, CopyEvent.Kind kind, String description) {
        catalog.insertEvent(new CopyEvent(UUID.randomUUID(), ctx.libraryId(), copyId, kind, description, ctx.now(),
                ctx.nextVersion()));
    }

    private MediaItem requireItem(CommandContext ctx, UUID id) {
        return catalog.findItem(ctx.libraryId(), id).filter(m -> !m.isDeleted()).orElseThrow(() -> notFound("item"));
    }

    public Copy requireCopy(CommandContext ctx, UUID id) {
        return catalog.findCopy(ctx.libraryId(), id).filter(c -> !c.isDeleted()).orElseThrow(() -> notFound("copy"));
    }

    private static LocalDate today(CommandContext ctx) {
        return LocalDate.ofInstant(ctx.now(), ZONE);
    }

    public static String label(Condition c) {
        String n = c.name();
        return n.charAt(0) + n.substring(1).toLowerCase(java.util.Locale.ROOT);
    }

    private static String orDash(String s) {
        return s == null ? "–" : s;
    }

    private static String capitalise(String s) {
        return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    private static void copyFields(JsonNode changes, ObjectNode target, Set<String> allowed) {
        if (changes == null || !changes.isObject()) {
            return;
        }
        Iterator<Map.Entry<String, JsonNode>> it = changes.properties().iterator();
        while (it.hasNext()) {
            Map.Entry<String, JsonNode> e = it.next();
            if (allowed.contains(e.getKey())) {
                target.set(e.getKey(), e.getValue());
            }
        }
    }

    private static DomainException notFound(String what) {
        return new DomainException(ErrorCode.NOT_FOUND, "The " + what + " does not exist (any more).",
                "It may have been removed on another device. Check the catalog.");
    }
}
