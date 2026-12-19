package com.coastline.plms.domain.reservation;

import java.time.LocalDate;
import java.util.Locale;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.patron.PatronStatus;

/**
 * Rules for reservations (FR-36 – FR-40, UC-11). The devices check the same rules
 * (client/src/reservations/reservationRules.ts); both are tested with rules/reservation-rules.json (NFR-12).
 */
public final class ReservationRules {

    private ReservationRules() {
    }

    /** What UC-11 step 2 checks. {@code openReservation} is null if the patron has none for the item. */
    public record Request(String patronName, PatronStatus patronStatus, String title, boolean copyAvailable,
            boolean patronHasLoan, ReservationStatus openReservation, int queuePosition) {
    }

    /**
     * FR-37, UC-11 step 2: a reservation is only possible for an item without an Available copy (2a: lend instead),
     * and not for a patron who already has the item on loan or a reservation for it (2b). Blocked patrons may reserve
     * (they must pay or return before the held copy can be lent to them).
     */
    public static void checkCanReserve(Request r) {
        if (r.patronStatus() == PatronStatus.DEACTIVATED) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, r.patronName() + " is deactivated and cannot reserve.",
                    "Reactivate the patron first.");
        }
        if (r.patronHasLoan()) {
            throw refused(r.patronName() + " already has “" + r.title() + "” on loan.",
                    "A patron cannot reserve an item they have borrowed.");
        }
        if (r.openReservation() == ReservationStatus.READY) {
            throw refused("A copy of “" + r.title() + "” is already held for " + r.patronName() + ".",
                    "Lend the held copy to " + r.patronName() + ".");
        }
        if (r.openReservation() == ReservationStatus.WAITING) {
            throw refused(r.patronName() + " has already reserved “" + r.title() + "” (number " + r.queuePosition()
                    + " in the queue).", "Open the item to see its reservation queue.");
        }
        if (r.copyAvailable()) {
            throw refused("A copy of “" + r.title() + "” is available.",
                    "Lend the available copy to " + r.patronName() + " instead.");
        }
    }

    /** FR-38: the copy is held until the current date plus the hold period. */
    public static LocalDate holdExpiry(LocalDate today, int holdPeriodDays) {
        return today.plusDays(holdPeriodDays);
    }

    /**
     * FR-40, UC-11 3a: Waiting and Ready reservations can be cancelled. Cancelling a cancelled reservation changes
     * nothing (e.g. done on two devices).
     */
    public static boolean checkCanCancel(Reservation r) {
        return switch (r.status()) {
            case WAITING, READY -> true;
            case CANCELLED -> false;
            case FULFILLED, EXPIRED -> throw new DomainException(ErrorCode.NOT_ALLOWED,
                    "The reservation is already " + r.status().name().toLowerCase(Locale.ROOT) + ".",
                    "Reload the reservations; another device may have changed it.");
        };
    }

    private static DomainException refused(String message, String hint) {
        return new DomainException(ErrorCode.RESERVATION_NOT_ALLOWED, message, hint);
    }
}
