package com.coastline.plms.application.notification;

import java.time.Clock;
import java.util.List;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.notification.PushGateway.Outcome;
import com.coastline.plms.application.notification.PushGateway.PushMessage;
import com.coastline.plms.application.notification.PushGateway.PushSubscription;
import com.coastline.plms.application.notification.PushGateway.Result;
import com.coastline.plms.application.sync.SyncControl;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.NotificationRepository;
import com.coastline.plms.infrastructure.persistence.PushSubscriptionRepository;
import org.springframework.stereotype.Service;

/**
 * The settings of the notifications (FR-53, FR-54): notifications of this device (Web Push subscription), a test
 * notification, e-mail reminders to the patrons, and running the checks of UC-16 at once.
 */
@Service
public class NotificationControl {

    private final PushSubscriptionRepository subscriptions;
    private final PushGateway push;
    private final PushObserver pushObserver;
    private final LibraryRepository libraries;
    private final NotificationRepository notifications;
    private final SyncControl sync;
    private final Clock clock;

    public NotificationControl(PushSubscriptionRepository subscriptions, PushGateway push, PushObserver pushObserver,
            LibraryRepository libraries, NotificationRepository notifications, SyncControl sync, Clock clock) {
        this.subscriptions = subscriptions;
        this.push = push;
        this.pushObserver = pushObserver;
        this.libraries = libraries;
        this.notifications = notifications;
        this.sync = sync;
        this.clock = clock;
    }

    public record Settings(boolean emailReminders, boolean readingReminders, String pushPublicKey,
            boolean pushOnThisDevice) {
    }

    public Settings settings(CurrentUser user) {
        return new Settings(libraries.emailReminders(user.libraryId()), libraries.readingReminders(user.libraryId()),
                push.publicKey(), !subscriptions.ofSession(user.sessionId()).isEmpty());
    }

    /** FR-54: e-mail reminders to the patrons on or off. */
    public Settings setEmailReminders(CurrentUser user, boolean on) {
        libraries.setEmailReminders(user.libraryId(), on);
        return settings(user);
    }

    /** FR-74: reading reminders on or off. */
    public Settings setReadingReminders(CurrentUser user, boolean on) {
        libraries.setReadingReminders(user.libraryId(), on);
        return settings(user);
    }

    /** FR-53: this device receives the notifications of the library (until the logout). */
    public void subscribe(CurrentUser user, PushSubscription s) {
        if (s == null || blank(s.endpoint()) || blank(s.p256dh()) || blank(s.auth())
                || !(s.endpoint().startsWith("https://") || s.endpoint().startsWith("http://localhost"))) {
            throw new DomainException(ErrorCode.VALIDATION, "The browser did not give a valid push subscription.",
                    "Reload the page and turn the notifications on again.");
        }
        subscriptions.save(user.libraryId(), user.sessionId(), s, clock.instant());
    }

    public void unsubscribe(CurrentUser user, String endpoint) {
        subscriptions.delete(user.sessionId(), endpoint);
    }

    /** Sends a test notification to this device; tells why it did not work. */
    public void sendTest(CurrentUser user) {
        List<PushSubscription> own = subscriptions.ofSession(user.sessionId());
        if (own.isEmpty()) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, "Notifications are not turned on for this device.",
                    "Turn them on first.");
        }
        for (PushSubscription s : own) {
            Outcome o = pushObserver.deliver(s, new PushMessage("PLMS", "Notifications work on this device.", "/",
                    "test"));
            if (o.result() != Result.SENT) {
                throw new DomainException(ErrorCode.PUSH_FAILED,
                        "The push service of the browser did not accept the notification (" + o.error() + ").",
                        o.result() == Result.GONE ? "Turn the notifications on again."
                                : "Check the internet connection and try again.");
            }
        }
    }

    /** UC-16 at once ("Run checks now"); returns the number of new notifications. */
    public long runChecksNow(CurrentUser user) {
        long before = notifications.count(user.libraryId());
        sync.runChecks(user.libraryId());
        return notifications.count(user.libraryId()) - before;
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
