package com.coastline.plms.application.notification;

import com.coastline.plms.domain.notification.Notification;

/**
 * Observer of the Observer pattern (NFR-16): is told about every new notification after it has been stored, e.g. to
 * send it to the devices (Web Push) or to e-mail the patron concerned. Observers are called after the transaction
 * that created the notification has been committed, outside the request.
 */
public interface NotificationObserver {

    void notificationIssued(Notification notification);
}
