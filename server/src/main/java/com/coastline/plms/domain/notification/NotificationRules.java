package com.coastline.plms.domain.notification;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.catalog.MediaKind;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanRules;
import com.coastline.plms.domain.progress.ProgressRules;

/**
 * When a notification is due and what it says (FR-47, FR-50 – FR-52, UC-16). The texts are in English (NFR-4), dates
 * as DD.MM.YYYY. The dedup key makes sure that each situation produces one notification: a due-soon notification once
 * per due date (decision 9: again after a renewal), an overdue notification once per day (FR-51), a ready or expired
 * notification once per reservation.
 */
public final class NotificationRules {

    private NotificationRules() {
    }

    /** What a check found: the type, the text and the key that makes it unique. */
    public record Due(NotificationType type, String dedupKey, String message) {
    }

    /**
     * FR-50, FR-51: an active loan is due soon when its due date is at most {@code reminderDays} away (0: on the due
     * date), overdue the day after its due date. Scenario lateReturnWithFine: reminder 2 days, due 15.11. – due soon
     * on 13.11. ("due in 2 days"), overdue on 16.11.
     *
     * @param label "Dune (copy 1)"
     */
    public static Optional<Due> forLoan(Loan loan, String label, String patron, LocalDate today, int reminderDays) {
        if (!loan.isActive()) {
            return Optional.empty();
        }
        long days = ChronoUnit.DAYS.between(today, loan.dueDate());
        String due = loan.dueDate().format(LoanRules.DATE);
        if (days < 0) {
            long late = -days;
            return Optional.of(new Due(NotificationType.OVERDUE, "OVERDUE:" + loan.id() + ":" + today,
                    label + " lent to " + patron + " is " + late + " day" + (late == 1 ? "" : "s") + " overdue (due "
                            + due + ")."));
        }
        if (days <= reminderDays) {
            String when = days == 0 ? "today" : days == 1 ? "tomorrow" : "in " + days + " days";
            return Optional.of(new Due(NotificationType.DUE_SOON, "DUE_SOON:" + loan.id() + ":" + loan.dueDate(),
                    label + " lent to " + patron + " is due " + when + " (" + due + ")."));
        }
        return Optional.empty();
    }

    /** FR-52: "Dune (copy 1) is held for Zeynep Ak until 22.11.2026." */
    public static Due ready(UUID reservationId, String label, String patron, LocalDate holdExpiry) {
        return new Due(NotificationType.RESERVATION_READY, "READY:" + reservationId,
                label + " is held for " + patron + " until " + holdExpiry.format(LoanRules.DATE) + ".");
    }

    /**
     * FR-52: "The hold of Dune for Zeynep Ak expired on 23.11.2026; the copy is now held for Can Demir." or "…; the
     * copy is available again."
     *
     * @param next the patron who gets the copy now, or null
     */
    public static Due holdExpired(UUID reservationId, String title, String patron, LocalDate on, String next) {
        return new Due(NotificationType.HOLD_EXPIRED, "EXPIRED:" + reservationId,
                "The hold of " + title + " for " + patron + " expired on " + on.format(LoanRules.DATE) + "; "
                        + (next == null ? "the copy is available again." : "the copy is now held for " + next + "."));
    }

    /**
     * FR-47: the number of Available copies has fallen below the low-stock threshold of the item – i.e. it was at
     * least the threshold before the change and is below it now. A threshold of 0 is off (decision 8).
     */
    public static boolean fellBelowThreshold(int availableBefore, int availableAfter, int threshold) {
        return threshold > 0 && availableBefore >= threshold && availableAfter < threshold;
    }

    /** "Low stock: “Dune” has 0 available copies (threshold 1)." */
    public static String lowStock(String title, int available, int threshold) {
        return "Low stock: “" + title + "” has " + available + " available cop" + (available == 1 ? "y" : "ies")
                + " (threshold " + threshold + ").";
    }

    /**
     * FR-75: "You passed 75 % of “The Name of the Wind” (497 of 662 pages)." or, when the item is completed, "You
     * finished reading “The Name of the Wind”. Rate it on its page." Once per milestone and round (a restarted item
     * passes them again).
     */
    public static Due milestone(UUID mediaItemId, int round, int milestone, String title, MediaKind kind, int position,
            int total) {
        String message = milestone >= 100
                ? "You finished " + (kind == MediaKind.BOOK ? "reading" : "watching") + " “" + title
                        + "”. Rate it on its page."
                : "You passed " + milestone + " % of “" + title + "” (" + position + " of " + total + " "
                        + ProgressRules.unit(kind) + ").";
        return new Due(NotificationType.MILESTONE, "MILESTONE:" + mediaItemId + ":" + round + ":" + milestone,
                message);
    }

    /**
     * FR-74: "You have not logged a reading session for “The Name of the Wind” since 04.11.2026 (412 of 662 pages,
     * 62 %)." Once per pause: a new session (or a restart) starts the count again.
     */
    public static Due readingReminder(UUID mediaItemId, int round, LocalDate lastSessionOn, String title,
            MediaKind kind, int position, int total) {
        return new Due(NotificationType.READING_REMINDER,
                "READING:" + mediaItemId + ":" + round + ":" + lastSessionOn,
                "You have not logged a " + (kind == MediaKind.BOOK ? "reading" : "viewing") + " session for “" + title
                        + "” since " + lastSessionOn.format(LoanRules.DATE) + " (" + position + " of " + total + " "
                        + ProgressRules.unit(kind) + ", " + ProgressRules.percent(position, total) + " %).");
    }
}
