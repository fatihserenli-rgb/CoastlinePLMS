package com.coastline.plms.application.patron;

import java.util.UUID;

import com.coastline.plms.application.sync.CommandHandler;
import com.coastline.plms.domain.patron.PatronData;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** The commands of UC-2 Manage Patron Accounts (sent by the devices through the sync interface). */
@Configuration
public class PatronCommands {

    public record AddPatron(UUID id, String name, String email, String phone) {
    }

    public record UpdatePatron(UUID id, JsonNode changes) {
    }

    public record ById(UUID id) {
    }

    @Bean
    CommandHandler addPatronHandler(PatronControl patrons, ObjectMapper json) {
        return CommandHandler.of("AddPatron", (ctx, payload) -> {
            AddPatron c = json.treeToValue(payload, AddPatron.class);
            patrons.addPatron(ctx, require(c.id()), new PatronData(c.name(), c.email(), c.phone()));
        });
    }

    @Bean
    CommandHandler updatePatronHandler(PatronControl patrons, ObjectMapper json) {
        return CommandHandler.of("UpdatePatron", (ctx, payload) -> {
            UpdatePatron c = json.treeToValue(payload, UpdatePatron.class);
            patrons.updatePatron(ctx, require(c.id()), c.changes(), payload.get("before"));
        });
    }

    @Bean
    CommandHandler deactivatePatronHandler(PatronControl patrons, ObjectMapper json) {
        return CommandHandler.of("DeactivatePatron",
                (ctx, payload) -> patrons.deactivatePatron(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    /** NFR-26: the personal data of the patron is deleted. */
    @Bean
    CommandHandler erasePatronHandler(PatronControl patrons, ObjectMapper json) {
        return CommandHandler.of("ErasePatron",
                (ctx, payload) -> patrons.erasePersonalData(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    @Bean
    CommandHandler reactivatePatronHandler(PatronControl patrons, ObjectMapper json) {
        return CommandHandler.of("ReactivatePatron",
                (ctx, payload) -> patrons.reactivatePatron(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    private static UUID require(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("id missing");
        }
        return id;
    }
}
