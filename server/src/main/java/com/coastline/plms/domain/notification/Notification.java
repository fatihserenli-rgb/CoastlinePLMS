package com.coastline.plms.domain.notification;

import java.time.Instant;
import java.util.UUID;

/**
 * Class Notification of the analysis model: a message to the librarian about a due, overdue, ready or expired item or
 * about low stock (FR-47, FR-50 – FR-53). It is shown in the application, kept in the notification list until it is
 * marked as read, and – where allowed – sent to the devices and e-mailed to the patron concerned.
 */
public record Notification(UUID id, UUID libraryId, NotificationType type, String message, Instant createdOn,
        boolean read, String dedupKey, UUID loanId, UUID reservationId, UUID mediaItemId, UUID patronId,
        String emailStatus, String emailTo, String emailError, long version) {

    /** Where the notification leads in the application (also the target of a notification of the device). */
    public String link() {
        return switch (type) {
            case DUE_SOON, OVERDUE -> patronId != null ? "/patrons/" + patronId : "/loans";
            case RESERVATION_READY, LOW_STOCK -> mediaItemId != null ? "/catalog/" + mediaItemId : "/reservations";
            case HOLD_EXPIRED -> "/reservations?filter=ALL";
            case MILESTONE, READING_REMINDER -> mediaItemId != null ? "/catalog/" + mediaItemId : "/catalog";
            default -> "/";
        };
    }
}
