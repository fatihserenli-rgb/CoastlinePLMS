package com.coastline.plms.application.library;

import com.coastline.plms.application.sync.CommandHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** UC-18: the policy is changed with a command like every other library data, so that it also works offline. */
@Configuration
public class LibraryCommands {

    @Bean
    CommandHandler updatePolicyHandler(LibraryControl library) {
        return CommandHandler.of("UpdatePolicy", (ctx, payload) -> library.updatePolicy(ctx, payload.path("changes"), payload.get("before")));
    }
}
