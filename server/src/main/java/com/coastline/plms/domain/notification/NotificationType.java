package com.coastline.plms.domain.notification;

/** Enumeration NotificationType (Figure 3.7); reading reminders and milestones come from the progress tracking. */
public enum NotificationType {
    DUE_SOON,
    OVERDUE,
    RESERVATION_READY,
    HOLD_EXPIRED,
    LOW_STOCK,
    READING_REMINDER,
    MILESTONE;

    /** FR-54: the reminders that are e-mailed to the patron concerned when e-mail reminders are on. */
    public boolean emailsPatron() {
        return this == DUE_SOON || this == OVERDUE || this == RESERVATION_READY;
    }

    /** "Due soon" – the title of a notification of the device. */
    public String title() {
        return switch (this) {
            case DUE_SOON -> "Due soon";
            case OVERDUE -> "Overdue";
            case RESERVATION_READY -> "Reservation ready";
            case HOLD_EXPIRED -> "Hold expired";
            case LOW_STOCK -> "Low stock";
            case READING_REMINDER -> "Reading reminder";
            case MILESTONE -> "Milestone";
        };
    }
}
