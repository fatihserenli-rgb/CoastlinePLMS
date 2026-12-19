package com.coastline.plms.application.fine;

import java.math.BigDecimal;
import java.util.UUID;

import com.coastline.plms.application.sync.CommandHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/** The commands of UC-12 Manage Fines. (Fines themselves are created by the return of a copy, UC-9.) */
@Configuration
public class FineCommands {

    /** id = the fine; paymentId is chosen by the device, so that a payment sent twice is recorded once. */
    public record RecordPayment(UUID id, UUID paymentId, BigDecimal amount) {
    }

    public record WaiveFine(UUID id, String reason) {
    }

    @Bean
    CommandHandler recordPaymentHandler(FineControl fines, ObjectMapper json) {
        return CommandHandler.of("RecordPayment", (ctx, payload) -> {
            RecordPayment c = json.treeToValue(payload, RecordPayment.class);
            fines.recordPayment(ctx, require(c.id()), require(c.paymentId()), c.amount());
        });
    }

    @Bean
    CommandHandler waiveFineHandler(FineControl fines, ObjectMapper json) {
        return CommandHandler.of("WaiveFine", (ctx, payload) -> {
            WaiveFine c = json.treeToValue(payload, WaiveFine.class);
            fines.waive(ctx, require(c.id()), c.reason());
        });
    }

    private static UUID require(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("id missing");
        }
        return id;
    }
}
