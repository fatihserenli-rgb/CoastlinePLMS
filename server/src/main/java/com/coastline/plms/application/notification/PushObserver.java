package com.coastline.plms.application.notification;

import java.time.Clock;

import com.coastline.plms.application.notification.PushGateway.Outcome;
import com.coastline.plms.application.notification.PushGateway.PushMessage;
import com.coastline.plms.application.notification.PushGateway.PushSubscription;
import com.coastline.plms.domain.notification.Notification;
import com.coastline.plms.infrastructure.persistence.PushSubscriptionRepository;
import org.springframework.stereotype.Component;

/**
 * FR-53: shows every notification as a notification of the devices that allowed it (Web Push), also when the app is
 * closed. A subscription that the browser has withdrawn is forgotten.
 */
@Component
public class PushObserver implements NotificationObserver {

    private final PushSubscriptionRepository subscriptions;
    private final PushGateway push;
    private final Clock clock;

    public PushObserver(PushSubscriptionRepository subscriptions, PushGateway push, Clock clock) {
        this.subscriptions = subscriptions;
        this.push = push;
        this.clock = clock;
    }

    @Override
    public void notificationIssued(Notification n) {
        PushMessage message = new PushMessage(n.type().title(), n.message(), n.link(), n.dedupKey());
        for (PushSubscription s : subscriptions.activeOfLibrary(n.libraryId(), clock.instant())) {
            deliver(s, message);
        }
    }

    /** Sends one message; returns the outcome (also used for the test notification of the settings). */
    public Outcome deliver(PushSubscription s, PushMessage message) {
        Outcome outcome = push.send(s, message);
        switch (outcome.result()) {
            case SENT -> subscriptions.recordResult(s.endpoint(), clock.instant(), null);
            case GONE -> subscriptions.deleteEndpoint(s.endpoint());
            case FAILED -> subscriptions.recordResult(s.endpoint(), clock.instant(), outcome.error());
        }
        return outcome;
    }
}
