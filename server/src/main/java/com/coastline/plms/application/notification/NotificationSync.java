package com.coastline.plms.application.notification;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.CommandHandler;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.domain.notification.Notification;
import com.coastline.plms.domain.notification.NotificationType;
import com.coastline.plms.infrastructure.persistence.NotificationRepository;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

/**
 * Notifications in the synchronisation: sent to the devices as type "notification" (FR-53: the notification list of
 * every device), and the command MarkNotificationsRead (also offline).
 */
@Configuration
public class NotificationSync {

    /** The form in which notifications are sent to the devices. */
    public record NotificationView(UUID id, NotificationType type, String message, Instant createdOn, boolean read,
            String link, UUID loanId, UUID reservationId, UUID mediaItemId, UUID patronId, String emailStatus,
            String emailTo, String emailError, long version) {

        static NotificationView of(Notification n) {
            return new NotificationView(n.id(), n.type(), n.message(), n.createdOn(), n.read(), n.link(), n.loanId(),
                    n.reservationId(), n.mediaItemId(), n.patronId(), n.emailStatus(), n.emailTo(), n.emailError(),
                    n.version());
        }
    }

    public record MarkNotificationsRead(List<UUID> ids) {
    }

    @Bean
    ChangeSource notificationChanges(NotificationRepository notifications) {
        return (libraryId, since, upTo, limit) -> notifications.changedSince(libraryId, since, upTo, limit).stream()
                .map(n -> new EntityChange("notification", n.id(), n.version(), false, NotificationView.of(n)))
                .toList();
    }

    @Bean
    CommandHandler markNotificationsReadHandler(NotificationCenter center, ObjectMapper json) {
        return CommandHandler.of("MarkNotificationsRead", (ctx, payload) -> {
            MarkNotificationsRead c = json.treeToValue(payload, MarkNotificationsRead.class);
            if (c.ids() == null) {
                throw new IllegalArgumentException("ids missing");
            }
            center.markRead(ctx, c.ids().stream().limit(1000).toList());
        });
    }
}
