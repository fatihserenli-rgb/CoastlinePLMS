package com.coastline.plms.application.catalog;

import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.CommandHandler;
import com.coastline.plms.domain.catalog.Condition;
import com.coastline.plms.domain.catalog.CopyData;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.application.reservation.ReservationControl;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** The commands of the catalog (sent by the devices through the sync interface). */
@Configuration
public class CatalogCommands {

    public record NewCopy(UUID id, String shelfLocation, Condition condition, LocalDate acquisitionDate) {
        CopyData data() {
            return new CopyData(shelfLocation, condition, acquisitionDate);
        }
    }

    public record AddMediaItem(UUID id, MediaItemData item, NewCopy firstCopy) {
    }

    public record UpdateMediaItem(UUID id, JsonNode changes) {
    }

    public record AddCopy(UUID id, UUID mediaItemId, String shelfLocation, Condition condition,
            LocalDate acquisitionDate) {
    }

    public record UpdateCopy(UUID id, JsonNode changes) {
    }

    @Bean
    CommandHandler addMediaItemHandler(CatalogControl catalog, ObjectMapper json) {
        return handler("AddMediaItem", (ctx, payload) -> {
            AddMediaItem c = json.treeToValue(payload, AddMediaItem.class);
            NewCopy first = c.firstCopy();
            catalog.addMediaItem(ctx, require(c.id()), c.item(), first == null ? null : require(first.id()),
                    first == null ? null : first.data());
        });
    }

    @Bean
    CommandHandler updateMediaItemHandler(CatalogControl catalog, ObjectMapper json) {
        return handler("UpdateMediaItem", (ctx, payload) -> {
            UpdateMediaItem c = json.treeToValue(payload, UpdateMediaItem.class);
            catalog.updateMediaItem(ctx, require(c.id()), c.changes(), payload.get("before"));
        });
    }

    @Bean
    CommandHandler addCopyHandler(CatalogControl catalog, ObjectMapper json) {
        return handler("AddCopy", (ctx, payload) -> {
            AddCopy c = json.treeToValue(payload, AddCopy.class);
            catalog.addCopy(ctx, require(c.id()), require(c.mediaItemId()),
                    new CopyData(c.shelfLocation(), c.condition(), c.acquisitionDate()));
        });
    }

    @Bean
    CommandHandler updateCopyHandler(CatalogControl catalog, ObjectMapper json) {
        return handler("UpdateCopy", (ctx, payload) -> {
            UpdateCopy c = json.treeToValue(payload, UpdateCopy.class);
            catalog.updateCopy(ctx, require(c.id()), c.changes(), payload.get("before"));
        });
    }

    /** Commands that name only the row they act on. */
    public record ById(UUID id) {
    }

    @Bean
    CommandHandler removeMediaItemHandler(CatalogControl catalog, ObjectMapper json) {
        return handler("RemoveMediaItem",
                (ctx, payload) -> catalog.removeMediaItem(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    @Bean
    CommandHandler removeCopyHandler(CatalogControl catalog, ObjectMapper json) {
        return handler("RemoveCopy",
                (ctx, payload) -> catalog.removeCopy(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    @Bean
    CommandHandler markCopyLostHandler(CatalogControl catalog, ObjectMapper json) {
        return handler("MarkCopyLost",
                (ctx, payload) -> catalog.markCopyLost(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    @Bean
    CommandHandler markCopyFoundHandler(CatalogControl catalog, ReservationControl reservations, ObjectMapper json) {
        return handler("MarkCopyFound", (ctx, payload) -> catalog.markCopyFound(ctx,
                require(json.treeToValue(payload, ById.class).id()), reservations::holdForNext));
    }

    private static UUID require(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("id missing");
        }
        return id;
    }

    private interface Body {
        void handle(CommandContext ctx, JsonNode payload);
    }

    private static CommandHandler handler(String type, Body body) {
        return new CommandHandler() {
            @Override
            public String type() {
                return type;
            }

            @Override
            public void handle(CommandContext context, JsonNode payload) {
                body.handle(context, payload);
            }
        };
    }
}
