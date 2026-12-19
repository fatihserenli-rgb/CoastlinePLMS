package com.coastline.plms.application.sync;

import tools.jackson.databind.JsonNode;

/**
 * Applies one kind of command (Command pattern). Each module registers its handlers as Spring beans; SyncControl
 * finds the handler by {@link #type()}. Rule violations are thrown as DomainException and reject the command.
 */
public interface CommandHandler {

    /** Name of the command, e.g. "AddMediaItem". */
    String type();

    void handle(CommandContext context, JsonNode payload);

    /** A handler for {@code type} that runs {@code body}. */
    static CommandHandler of(String type, java.util.function.BiConsumer<CommandContext, JsonNode> body) {
        return new CommandHandler() {
            @Override
            public String type() {
                return type;
            }

            @Override
            public void handle(CommandContext context, JsonNode payload) {
                body.accept(context, payload);
            }
        };
    }
}
