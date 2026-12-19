package com.coastline.plms.application.progress;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.progress.ProgressControl.SessionInput;
import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.CommandHandler;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.domain.progress.Progress;
import com.coastline.plms.domain.progress.ProgressStatus;
import com.coastline.plms.infrastructure.persistence.ProgressRepository;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * Progress in the synchronisation: type "progress" (id = the media item, with all sessions) and the commands of UC-15:
 * LogSession, DeleteSession, RestartProgress and ReviewItem.
 */
@Configuration
public class ProgressSync {

    public record ProgressView(UUID id, ProgressStatus status, int currentPosition, int round, String review,
            LocalDate startedOn, LocalDate completedOn, LocalDate lastSessionOn, List<SessionView> sessions,
            Instant createdAt, Instant updatedAt, long version) {

        public record SessionView(UUID id, int round, LocalDate date, int amount, int positionAfter, String sections,
                Integer durationMinutes, Instant createdAt) {
        }

        static ProgressView of(Progress p) {
            return new ProgressView(p.mediaItemId(), p.status(), p.currentPosition(), p.round(), p.review(),
                    p.startedOn(), p.completedOn(), p.lastSessionOn(),
                    p.sessions().stream().map(s -> new SessionView(s.id(), s.round(), s.date(), s.amount(),
                            s.positionAfter(), s.sections(), s.durationMinutes(), s.createdAt())).toList(),
                    p.createdAt(), p.updatedAt(), p.version());
        }
    }

    /** id = the media item */
    public record LogSession(UUID id, UUID sessionId, LocalDate date, Integer amount, String sections,
            Integer durationMinutes) {
    }

    public record DeleteSession(UUID id, UUID sessionId) {
    }

    public record ById(UUID id) {
    }

    public record ReviewItem(UUID id, String review) {
    }

    @Bean
    ChangeSource progressChanges(ProgressRepository progress) {
        return (libraryId, since, upTo, limit) -> progress.changedSince(libraryId, since, upTo, limit).stream()
                .map(p -> new EntityChange("progress", p.mediaItemId(), p.version(), false, ProgressView.of(p)))
                .toList();
    }

    @Bean
    CommandHandler logSessionHandler(ProgressControl progress, ObjectMapper json) {
        return CommandHandler.of("LogSession", (ctx, payload) -> {
            LogSession c = json.treeToValue(payload, LogSession.class);
            progress.logSession(ctx, require(c.id()), new SessionInput(require(c.sessionId()), c.date(), c.amount(),
                    c.sections(), c.durationMinutes()));
        });
    }

    @Bean
    CommandHandler deleteSessionHandler(ProgressControl progress, ObjectMapper json) {
        return CommandHandler.of("DeleteSession", (ctx, payload) -> {
            DeleteSession c = json.treeToValue(payload, DeleteSession.class);
            progress.deleteSession(ctx, require(c.id()), require(c.sessionId()));
        });
    }

    @Bean
    CommandHandler restartProgressHandler(ProgressControl progress, ObjectMapper json) {
        return CommandHandler.of("RestartProgress",
                (ctx, payload) -> progress.restart(ctx, require(json.treeToValue(payload, ById.class).id())));
    }

    @Bean
    CommandHandler reviewItemHandler(ProgressControl progress, ObjectMapper json) {
        return CommandHandler.of("ReviewItem", (ctx, payload) -> {
            ReviewItem c = json.treeToValue(payload, ReviewItem.class);
            progress.review(ctx, require(c.id()), c.review());
        });
    }

    private static UUID require(UUID id) {
        if (id == null) {
            throw new IllegalArgumentException("id missing");
        }
        return id;
    }
}
