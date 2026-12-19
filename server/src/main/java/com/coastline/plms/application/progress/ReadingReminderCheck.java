package com.coastline.plms.application.progress;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.notification.NotificationCenter;
import com.coastline.plms.application.notification.NotificationCenter.Subject;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.LibraryCheck;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.notification.NotificationRules;
import com.coastline.plms.domain.progress.Progress;
import com.coastline.plms.domain.progress.ProgressRules;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.NotificationRepository;
import com.coastline.plms.infrastructure.persistence.ProgressRepository;
import com.coastline.plms.infrastructure.persistence.ProgressRepository.Idle;
import org.springframework.stereotype.Component;

/**
 * FR-74, UC-16 3a: where reading reminders are enabled, InProgress items without a session during the reading reminder
 * interval of the policy get a reading reminder – once per pause (a new session starts the count again). Runs with the
 * other checks of the library every hour and before every synchronisation.
 */
@Component
public class ReadingReminderCheck implements LibraryCheck {

    private final ProgressRepository progress;
    private final LibraryRepository libraries;
    private final CatalogRepository catalog;
    private final NotificationRepository notifications;
    private final NotificationCenter center;

    public ReadingReminderCheck(ProgressRepository progress, LibraryRepository libraries, CatalogRepository catalog,
            NotificationRepository notifications, NotificationCenter center) {
        this.progress = progress;
        this.libraries = libraries;
        this.catalog = catalog;
        this.notifications = notifications;
        this.center = center;
    }

    @Override
    public boolean due(UUID libraryId, LocalDate today) {
        return !pending(libraryId, today).isEmpty();
    }

    @Override
    public void run(CommandContext ctx) {
        LocalDate today = LocalDate.ofInstant(ctx.now(), LibraryClock.ZONE);
        for (Idle idle : pending(ctx.libraryId(), today)) {
            MediaItem item = catalog.findItem(ctx.libraryId(), idle.mediaItemId()).orElse(null);
            Progress p = progress.find(ctx.libraryId(), idle.mediaItemId()).orElse(null);
            if (item == null || p == null) {
                continue;
            }
            MediaItemData d = item.data();
            Integer total = ProgressRules.totalOf(d.kind(), d.pageCount(), d.runtimeMinutes());
            center.issue(ctx, NotificationRules.readingReminder(idle.mediaItemId(), idle.round(),
                    idle.lastSessionOn(), d.title(), d.kind(), p.currentPosition(), total == null ? 0 : total),
                    new Subject(null, null, idle.mediaItemId(), null));
        }
    }

    /** The idle items whose reminder for this pause has not been issued yet. */
    private List<Idle> pending(UUID libraryId, LocalDate today) {
        if (!libraries.readingReminders(libraryId)) {
            return List.of();
        }
        int days = libraries.findPolicy(libraryId).map(p -> p.readingReminderDays()).orElse(7);
        List<Idle> idle = progress.idleSince(libraryId, today.minusDays(days));
        if (idle.isEmpty()) {
            return List.of();
        }
        List<String> keys = idle.stream().map(ReadingReminderCheck::key).toList();
        Set<String> existing = notifications.existingKeys(libraryId, keys);
        return idle.stream().filter(i -> !existing.contains(key(i))).toList();
    }

    private static String key(Idle i) {
        return NotificationRules.readingReminder(i.mediaItemId(), i.round(), i.lastSessionOn(), "", null, 0, 1)
                .dedupKey();
    }
}
