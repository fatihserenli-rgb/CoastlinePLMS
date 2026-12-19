package com.coastline.plms.application.reservation;

import java.util.UUID;

import com.coastline.plms.application.sync.CommandHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * The commands of UC-11 Reserve Media Item. The devices also send which reservation they expect to become Ready
 * (to show it at once, also offline); the server decides itself from its queue.
 */
@Configuration
public class ReservationCommands {

    public record ReserveMediaItem(UUID id, UUID mediaItemId, UUID patronId) {
    }

    public record CancelReservation(UUID id) {
    }

    @Bean
    CommandHandler reserveMediaItemHandler(ReservationControl reservations, ObjectMapper json) {
        return CommandHandler.of("ReserveMediaItem", (ctx, payload) -> {
            ReserveMediaItem c = json.treeToValue(payload, ReserveMediaItem.class);
            reservations.reserve(ctx, require(c.id()), require(c.mediaItemId()), require(c.patronId()));
        });
    }

    @Bean
    CommandHandler cancelReservationHandler(ReservationControl reservations, ObjectMapper json) {
        return CommandHandler.of("CancelReservation", (ctx, payload) -> reservations.cancel(ctx,
                require(json.treeToValue(payload, CancelReservation.class).id())));
    }

    private static UUID require(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("id missing");
        }
        return id;
    }
}
