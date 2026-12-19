package com.coastline.plms.application.progress;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.notification.NotificationCenter;
import com.coastline.plms.application.notification.NotificationCenter.Subject;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.notification.NotificationRules;
import com.coastline.plms.domain.progress.Progress;
import com.coastline.plms.domain.progress.ProgressRules;
import com.coastline.plms.domain.progress.ProgressStatus;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.ProgressRepository;
import org.springframework.stereotype.Service;

/**
 * Control object ProgressControl of the analysis model (UC-15 Track Progress, FR-59 – FR-63, FR-75, FR-76): records
 * reading and viewing sessions, completes and restarts items, keeps the review, and issues the milestone
 * notifications. Called inside the transaction of a command.
 */
@Service
public class ProgressControl {

    private final ProgressRepository progress;
    private final CatalogRepository catalog;
    private final NotificationCenter notifications;
    private final LibraryClock clock;

    public ProgressControl(ProgressRepository progress, CatalogRepository catalog, NotificationCenter notifications,
            LibraryClock clock) {
        this.progress = progress;
        this.catalog = catalog;
        this.notifications = notifications;
        this.clock = clock;
    }

    /** A session as the device sends it (FR-59: pages, chapters, duration; FR-60: minutes, scenes). */
    public record SessionInput(UUID sessionId, LocalDate date, Integer amount, String sections,
            Integer durationMinutes) {
    }

    /**
     * FR-59 – FR-63, FR-75: adds the session, advances the position (at most to the total), completes the item when
     * the total is reached and issues the milestone notification.
     */
    public void logSession(CommandContext ctx, UUID mediaItemId, SessionInput in) {
        if (in.sessionId() == null) {
            throw new IllegalArgumentException("sessionId missing");
        }
        if (progress.sessionExists(in.sessionId())) {
            return; // the device sent it twice
        }
        MediaItem item = requireItem(ctx, mediaItemId);
        MediaItemData d = item.data();
        Integer total = ProgressRules.totalOf(d.kind(), d.pageCount(), d.runtimeMinutes());
        LocalDate today = clock.today(ctx.libraryId());
        LocalDate date = in.date() == null ? today : in.date();
        Progress p = progress.find(ctx.libraryId(), mediaItemId)
                .orElseGet(() -> Progress.notStarted(mediaItemId, ctx.libraryId(), ctx.now()));
        ProgressRules.Logged logged = ProgressRules.log(d.kind(), total, p.currentPosition(), p.status(),
                in.amount(), in.durationMinutes(), in.sections(), date, today);
        LocalDate last = p.lastSessionOn() == null || date.isAfter(p.lastSessionOn()) ? date : p.lastSessionOn();
        Progress after = new Progress(mediaItemId, ctx.libraryId(), logged.status(), logged.position(), p.round(),
                p.review(), p.startedOn() == null ? date : p.startedOn(),
                logged.status() == ProgressStatus.COMPLETED ? date : null, last, p.sessions(), p.createdAt(),
                ctx.now(), ctx.nextVersion());
        progress.save(after);
        progress.insertSession(mediaItemId, new Progress.Session(in.sessionId(), p.round(), date, logged.counted(),
                logged.position(), ProgressRules.cleanSections(in.sections()), in.durationMinutes(), ctx.now()));
        if (logged.milestone() != null) {
            notifications.issue(ctx, NotificationRules.milestone(mediaItemId, p.round(), logged.milestone(),
                    d.title(), d.kind(), logged.position(), total), new Subject(null, null, mediaItemId, null));
        }
    }

    /**
     * Corrects a mistake: the session leaves the history (FR-76); a session of the current round also takes its
     * pages or minutes back from the position, and a completed item is in progress again when it falls below the
     * total.
     */
    public void deleteSession(CommandContext ctx, UUID mediaItemId, UUID sessionId) {
        Progress p = progress.find(ctx.libraryId(), mediaItemId).orElse(null);
        if (p == null || p.sessions().stream().noneMatch(s -> s.id().equals(sessionId))) {
            return; // deleted already
        }
        MediaItem item = requireItem(ctx, mediaItemId);
        Progress.Session gone = p.sessions().stream().filter(s -> s.id().equals(sessionId)).findFirst().orElseThrow();
        progress.deleteSession(mediaItemId, sessionId);
        if (gone.round() != p.round()) {
            touch(ctx, p, p.status(), p.currentPosition(), p.completedOn(), p.lastSessionOn());
            return;
        }
        Integer total = ProgressRules.totalOf(item.data().kind(), item.data().pageCount(),
                item.data().runtimeMinutes());
        int cap = total == null ? Integer.MAX_VALUE : total;
        int position = 0;
        LocalDate last = p.round() > 1 ? p.startedOn() : null;
        List<Progress.Session> rest = new ArrayList<>(p.sessionsOfRound());
        rest.removeIf(s -> s.id().equals(sessionId));
        for (Progress.Session s : rest) {
            position = Math.min(cap, position + s.amount());
            progress.updatePositionAfter(s.id(), position);
            last = last == null || s.date().isAfter(last) ? s.date() : last;
        }
        ProgressStatus status = total != null && position >= total ? ProgressStatus.COMPLETED
                : rest.isEmpty() && p.round() == 1 ? ProgressStatus.NOT_STARTED : ProgressStatus.IN_PROGRESS;
        touch(ctx, p, status, position, status == ProgressStatus.COMPLETED ? p.completedOn() : null, last);
    }

    /** UC-15 4a: a completed item is read or watched again – a new round from the beginning, InProgress. */
    public void restart(CommandContext ctx, UUID mediaItemId) {
        Progress p = progress.find(ctx.libraryId(), mediaItemId).orElse(null);
        if (p == null || p.status() != ProgressStatus.COMPLETED) {
            if (p != null && p.round() > 1 && p.sessionsOfRound().isEmpty()) {
                return; // restarted already, e.g. on another device
            }
            throw new DomainException(ErrorCode.NOT_ALLOWED, "Only a completed item can be restarted.",
                    "Log a session to continue it.");
        }
        requireItem(ctx, mediaItemId);
        LocalDate today = LocalDate.ofInstant(ctx.now(), LibraryClock.ZONE);
        progress.save(new Progress(mediaItemId, ctx.libraryId(), ProgressStatus.IN_PROGRESS, 0, p.round() + 1,
                p.review(), today, null, today, p.sessions(), p.createdAt(), ctx.now(), ctx.nextVersion()));
    }

    /** FR-63: the review of the item (the personal rating is a field of the media item). */
    public void review(CommandContext ctx, UUID mediaItemId, String review) {
        requireItem(ctx, mediaItemId);
        Progress p = progress.find(ctx.libraryId(), mediaItemId)
                .orElseGet(() -> Progress.notStarted(mediaItemId, ctx.libraryId(), ctx.now()));
        progress.save(new Progress(mediaItemId, ctx.libraryId(), p.status(), p.currentPosition(), p.round(),
                ProgressRules.cleanReview(review), p.startedOn(), p.completedOn(), p.lastSessionOn(), p.sessions(),
                p.createdAt(), ctx.now(), ctx.nextVersion()));
    }

    private void touch(CommandContext ctx, Progress p, ProgressStatus status, int position, LocalDate completedOn,
            LocalDate last) {
        progress.save(new Progress(p.mediaItemId(), p.libraryId(), status, position, p.round(), p.review(),
                p.startedOn(), completedOn, last, p.sessions(), p.createdAt(), ctx.now(), ctx.nextVersion()));
    }

    private MediaItem requireItem(CommandContext ctx, UUID id) {
        return catalog.findItem(ctx.libraryId(), id).filter(m -> !m.isDeleted())
                .orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND, "The item does not exist (any more).",
                        "It may have been removed on another device. Check the catalog."));
    }
}
