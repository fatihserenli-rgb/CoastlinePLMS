package com.coastline.plms.domain.reservation;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Class Reservation of the analysis model: a patron's place in the first-come, first-served queue of a media item
 * (FR-36 – FR-40). While Ready, a copy is held for the patron until the hold expiry date (FR-38). The queue position
 * is derived from the order of the Waiting reservations of the item ({@code requestedAt}).
 */
public record Reservation(UUID id, UUID libraryId, UUID mediaItemId, UUID patronId, LocalDate requestDate,
        Instant requestedAt, ReservationStatus status, UUID copyId, LocalDate holdExpiryDate, LocalDate closedDate,
        Instant createdAt, Instant updatedAt, long version) {

    /** FR-38: a copy is held for the patron until {@code holdExpiry}. */
    public Reservation ready(UUID heldCopy, LocalDate holdExpiry, Instant now, long newVersion) {
        return new Reservation(id, libraryId, mediaItemId, patronId, requestDate, requestedAt,
                ReservationStatus.READY, heldCopy, holdExpiry, null, createdAt, now, newVersion);
    }

    /** Fulfilled, Cancelled or Expired (Figure 3.14); the held copy is kept as history. */
    public Reservation closed(ReservationStatus to, LocalDate on, Instant now, long newVersion) {
        return new Reservation(id, libraryId, mediaItemId, patronId, requestDate, requestedAt, to, copyId,
                holdExpiryDate, on, createdAt, now, newVersion);
    }

    /** FR-39: the hold ends after the hold expiry date (held until 22 November: expired on 23 November). */
    public boolean holdExpired(LocalDate today) {
        return status == ReservationStatus.READY && holdExpiryDate != null && today.isAfter(holdExpiryDate);
    }
}
