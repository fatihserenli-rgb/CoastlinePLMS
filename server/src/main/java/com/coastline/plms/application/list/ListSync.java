package com.coastline.plms.application.list;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.CommandHandler;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.domain.list.CustomList;
import com.coastline.plms.domain.list.ListSort;
import com.coastline.plms.infrastructure.persistence.CustomListRepository;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Custom lists in the synchronisation: type "customList" (with the entries in order) and the commands of UC-14. */
@Configuration
public class ListSync {

    public record CustomListView(UUID id, String name, String description, ListSort sortOrder, LocalDate createdOn,
            List<EntryView> entries, Instant createdAt, Instant updatedAt, long version) {

        public record EntryView(UUID mediaItemId, Instant addedAt) {
        }

        static CustomListView of(CustomList l) {
            return new CustomListView(l.id(), l.name(), l.description(), l.sortOrder(), l.createdOn(),
                    l.entries().stream().map(e -> new EntryView(e.mediaItemId(), e.addedAt())).toList(), l.createdAt(),
                    l.updatedAt(), l.version());
        }
    }

    public record CreateList(UUID id, String name, String description) {
    }

    public record ById(UUID id) {
    }

    public record ListItems(UUID id, List<UUID> mediaItemIds) {
    }

    public record ListItem(UUID id, UUID mediaItemId) {
    }

    @Bean
    ChangeSource customListChanges(CustomListRepository lists) {
        return (libraryId, since, upTo, limit) -> lists.changedSince(libraryId, since, upTo, limit).stream()
                .map(l -> new EntityChange("customList", l.id(), l.version(), l.isDeleted(),
                        CustomListView.of(l)))
                .toList();
    }

    @Bean
    CommandHandler createListHandler(ListControl lists, ObjectMapper json) {
        return CommandHandler.of("CreateList", (ctx, payload) -> {
            CreateList c = json.treeToValue(payload, CreateList.class);
            lists.create(ctx, require(c.id()), c.name(), c.description());
        });
    }

    /** {"id": …, "changes": {"name"?, "description"?, "sortOrder"?}} – only the fields that changed. */
    @Bean
    CommandHandler updateListHandler(ListControl lists) {
        return CommandHandler.of("UpdateList", (ctx, payload) -> {
            UUID id = UUID.fromString(payload.path("id").asString());
            JsonNode changes = payload.path("changes");
            lists.update(ctx, id, changes.hasNonNull("name") ? changes.get("name").asString() : null,
                    changes.hasNonNull("description") ? changes.get("description").asString() : null,
                    changes.has("description"),
                    changes.hasNonNull("sortOrder") ? ListSort.valueOf(changes.get("sortOrder").asString()) : null);
        });
    }

    @Bean
    CommandHandler deleteListHandler(ListControl lists, ObjectMapper json) {
        return CommandHandler.of("DeleteList",
                (ctx, payload) -> lists.delete(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    @Bean
    CommandHandler addToListHandler(ListControl lists, ObjectMapper json) {
        return CommandHandler.of("AddToList", (ctx, payload) -> {
            ListItems c = json.treeToValue(payload, ListItems.class);
            lists.add(ctx, require(c.id()), c.mediaItemIds() == null ? List.of() : c.mediaItemIds());
        });
    }

    @Bean
    CommandHandler removeFromListHandler(ListControl lists, ObjectMapper json) {
        return CommandHandler.of("RemoveFromList", (ctx, payload) -> {
            ListItem c = json.treeToValue(payload, ListItem.class);
            lists.remove(ctx, require(c.id()), require(c.mediaItemId()));
        });
    }

    @Bean
    CommandHandler reorderListHandler(ListControl lists, ObjectMapper json) {
        return CommandHandler.of("ReorderList", (ctx, payload) -> {
            ListItems c = json.treeToValue(payload, ListItems.class);
            lists.reorder(ctx, require(c.id()), c.mediaItemIds() == null ? List.of() : c.mediaItemIds());
        });
    }

    private static UUID require(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("id missing");
        }
        return id;
    }
}
