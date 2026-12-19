package com.coastline.plms.application.reservation;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.domain.reservation.Reservation;
import com.coastline.plms.domain.reservation.ReservationStatus;

/**
 * The form in which reservations are sent to the devices (type "reservation"). The devices derive the queue position
 * from the Waiting reservations of an item, ordered by {@code requestedAt}.
 */
public record ReservationView(UUID id, UUID mediaItemId, UUID patronId, LocalDate requestDate, Instant requestedAt,
        ReservationStatus status, UUID copyId, LocalDate holdExpiryDate, LocalDate closedDate, Instant createdAt,
        Instant updatedAt, long version) {

    public static ReservationView of(Reservation r) {
        return new ReservationView(r.id(), r.mediaItemId(), r.patronId(), r.requestDate(), r.requestedAt(),
                r.status(), r.copyId(), r.holdExpiryDate(), r.closedDate(), r.createdAt(), r.updatedAt(),
                r.version());
    }
}
