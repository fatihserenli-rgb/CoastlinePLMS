package com.coastline.plms.application.notification;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;

import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.LibraryChanged;
import com.coastline.plms.domain.notification.Notification;
import com.coastline.plms.domain.notification.NotificationRules;
import com.coastline.plms.domain.notification.NotificationType;
import com.coastline.plms.infrastructure.persistence.NotificationRepository;
import com.coastline.plms.infrastructure.persistence.SyncRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Subject of the Observer pattern (NFR-16): issues the notifications of the library (FR-47, FR-50 – FR-53). A
 * notification is stored – and so shown in the application and synchronised to every device (type "notification") –
 * and then handed to the {@link NotificationObserver}s: notifications of the device (Web Push) and reminder e-mails
 * to the patrons (FR-54). Each situation produces one notification (dedup key, see {@link NotificationRules}).
 */
@Service
public class NotificationCenter {

    private static final Logger log = LoggerFactory.getLogger(NotificationCenter.class);

    private final NotificationRepository notifications;
    private final List<NotificationObserver> observers;
    private final Executor executor;
    private final SyncRepository sync;
    private final TransactionTemplate newTx;
    private final ApplicationEventPublisher events;

    public NotificationCenter(NotificationRepository notifications, List<NotificationObserver> observers,
            @Qualifier("notificationExecutor") Executor executor, SyncRepository sync,
            PlatformTransactionManager txManager, ApplicationEventPublisher events) {
        this.notifications = notifications;
        this.observers = observers;
        this.executor = executor;
        this.sync = sync;
        this.newTx = new TransactionTemplate(txManager);
        this.newTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.events = events;
    }

    /** What a notification is about; ids may be null. */
    public record Subject(UUID loanId, UUID reservationId, UUID mediaItemId, UUID patronId) {

        public static Subject none() {
            return new Subject(null, null, null, null);
        }
    }

    /**
     * Stores the notification (unless one with the same key exists) and tells the observers after the commit.
     *
     * @return the new notification, or empty if this situation was notified already
     */
    public Optional<Notification> issue(CommandContext ctx, NotificationType type, String dedupKey, String message,
            Subject about) {
        Notification n = new Notification(UUID.randomUUID(), ctx.libraryId(), type, message, ctx.now(), false,
                dedupKey, about.loanId(), about.reservationId(), about.mediaItemId(), about.patronId(), null, null,
                null, ctx.nextVersion());
        if (!notifications.insert(n)) {
            return Optional.empty();
        }
        afterCommit(() -> observers.forEach(o -> {
            try {
                o.notificationIssued(n);
            } catch (RuntimeException e) {
                log.error("Observer {} failed for notification {}", o.getClass().getSimpleName(), n.id(), e);
            }
        }));
        return Optional.of(n);
    }

    public Optional<Notification> issue(CommandContext ctx, NotificationRules.Due due, Subject about) {
        return issue(ctx, due.type(), due.dedupKey(), due.message(), about);
    }

    /** FR-53: the notifications are marked as read (on every device). */
    public void markRead(CommandContext ctx, Collection<UUID> ids) {
        notifications.markRead(ctx.libraryId(), ids, ctx.nextVersion());
    }

    /**
     * UC-16 step 5 / 5a: the result of the reminder e-mail is kept with the notification (and synchronised), also when
     * the mail server could not be reached.
     */
    public void recordEmail(Notification n, String status, String to, String error) {
        newTx.executeWithoutResult(s -> {
            sync.lockLibrary(n.libraryId());
            long version = sync.nextVersion();
            notifications.recordEmail(n.libraryId(), n.id(), status, to,
                    error == null || error.length() <= 300 ? error : error.substring(0, 300), version);
            sync.setLibraryVersion(n.libraryId(), version);
            events.publishEvent(new LibraryChanged(n.libraryId(), version));
        });
    }

    private void afterCommit(Runnable r) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    executor.execute(r);
                }
            });
        } else {
            executor.execute(r);
        }
    }
}
