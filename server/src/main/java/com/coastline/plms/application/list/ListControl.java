package com.coastline.plms.application.list;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.list.CustomList;
import com.coastline.plms.domain.list.ListRules;
import com.coastline.plms.domain.list.ListSort;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.CustomListRepository;
import org.springframework.stereotype.Service;

/**
 * Control object for UC-14 Manage Custom Lists (FR-55 – FR-58, FR-73): creating, renaming, sorting and deleting lists,
 * adding (also the accepted suggestions), removing and reordering their media items. Called inside the transaction
 * of a command.
 */
@Service
public class ListControl {

    private final CustomListRepository lists;
    private final CatalogRepository catalog;

    public ListControl(CustomListRepository lists, CatalogRepository catalog) {
        this.lists = lists;
        this.catalog = catalog;
    }

    /** FR-55: a new, empty list with a name no other list has (UC-14 1a). */
    public void create(CommandContext ctx, UUID id, String name, String description) {
        if (lists.find(ctx.libraryId(), id).isPresent()) {
            return; // the device sent it twice
        }
        String clean = ListRules.cleanName(name);
        ListRules.checkNameFree(clean, lists.nameKeys(ctx.libraryId(), id));
        lists.insert(new CustomList(id, ctx.libraryId(), clean, ListRules.cleanDescription(description),
                ListSort.MANUAL, LocalDate.ofInstant(ctx.now(), LibraryClock.ZONE), List.of(), ctx.now(), ctx.now(),
                null, ctx.nextVersion()));
    }

    /** Name, description and the sorting of the list (FR-58); only the given values change. */
    public void update(CommandContext ctx, UUID id, String name, String description, boolean descriptionGiven,
            ListSort sort) {
        CustomList l = require(ctx, id);
        String newName = l.name();
        if (name != null) {
            newName = ListRules.cleanName(name);
            ListRules.checkNameFree(newName, lists.nameKeys(ctx.libraryId(), id));
        }
        lists.update(new CustomList(id, ctx.libraryId(), newName,
                descriptionGiven ? ListRules.cleanDescription(description) : l.description(),
                sort == null ? l.sortOrder() : sort, l.createdOn(), l.entries(), l.createdAt(), ctx.now(), null,
                ctx.nextVersion()));
    }

    /** FR-57: only the list is deleted; the media items stay in the catalog. */
    public void delete(CommandContext ctx, UUID id) {
        CustomList l = lists.find(ctx.libraryId(), id).orElseThrow(() -> notFound());
        if (l.isDeleted()) {
            return;
        }
        lists.markDeleted(ctx.libraryId(), id, ctx.now(), ctx.nextVersion());
    }

    /** FR-56, FR-73: the items are added at the end (in this order); items already in the list stay where they are. */
    public void add(CustomList l, CommandContext ctx, List<UUID> mediaItemIds) {
        List<CustomList.Entry> entries = new ArrayList<>(l.entries());
        for (UUID item : mediaItemIds) {
            if (l.contains(item) || entries.stream().anyMatch(e -> e.mediaItemId().equals(item))) {
                continue;
            }
            if (catalog.findItem(ctx.libraryId(), item).filter(m -> !m.isDeleted()).isEmpty()) {
                throw new DomainException(ErrorCode.NOT_FOUND, "The item does not exist (any more).",
                        "It may have been removed on another device. Check the catalog.");
            }
            entries.add(new CustomList.Entry(item, ctx.now()));
        }
        if (entries.size() > ListRules.MAX_ITEMS) {
            throw new DomainException(ErrorCode.VALIDATION,
                    "A list can have at most " + ListRules.MAX_ITEMS + " items.", "Split it into two lists.");
        }
        save(ctx, l, entries);
    }

    public void add(CommandContext ctx, UUID id, List<UUID> mediaItemIds) {
        add(require(ctx, id), ctx, mediaItemIds);
    }

    /** FR-57: only the membership is removed. */
    public void remove(CommandContext ctx, UUID id, UUID mediaItemId) {
        CustomList l = require(ctx, id);
        if (!l.contains(mediaItemId)) {
            return; // removed already (e.g. on another device)
        }
        save(ctx, l, l.entries().stream().filter(e -> !e.mediaItemId().equals(mediaItemId)).toList());
    }

    /** FR-58: the manual order; the list is then shown in it. */
    public void reorder(CommandContext ctx, UUID id, List<UUID> order) {
        CustomList l = require(ctx, id);
        List<UUID> current = l.entries().stream().map(CustomList.Entry::mediaItemId).toList();
        List<CustomList.Entry> entries = new ArrayList<>();
        for (UUID item : ListRules.reorder(current, order)) {
            entries.add(l.entries().stream().filter(e -> e.mediaItemId().equals(item)).findFirst().orElseThrow());
        }
        lists.saveEntries(id, entries);
        lists.update(new CustomList(id, ctx.libraryId(), l.name(), l.description(), ListSort.MANUAL, l.createdOn(),
                entries, l.createdAt(), ctx.now(), null, ctx.nextVersion()));
    }

    /** FR-16: a removed media item leaves all lists. */
    public void removeEverywhere(CommandContext ctx, UUID mediaItemId) {
        for (UUID listId : lists.listsWith(ctx.libraryId(), mediaItemId)) {
            remove(ctx, listId, mediaItemId);
        }
    }

    private void save(CommandContext ctx, CustomList l, List<CustomList.Entry> entries) {
        lists.saveEntries(l.id(), entries);
        lists.update(new CustomList(l.id(), ctx.libraryId(), l.name(), l.description(), l.sortOrder(), l.createdOn(),
                entries, l.createdAt(), ctx.now(), null, ctx.nextVersion()));
    }

    private CustomList require(CommandContext ctx, UUID id) {
        return lists.find(ctx.libraryId(), id).filter(l -> !l.isDeleted()).orElseThrow(ListControl::notFound);
    }

    private static DomainException notFound() {
        return new DomainException(ErrorCode.NOT_FOUND, "The list does not exist (any more).",
                "It may have been deleted on another device.");
    }
}
