package com.coastline.plms.domain.reservation;

/** Enumeration ReservationStatus (Figure 3.7, state machine Figure 3.14). */
public enum ReservationStatus {
    WAITING,
    READY,
    FULFILLED,
    CANCELLED,
    EXPIRED;

    /** Waiting and Ready reservations are open; the others are history. */
    public boolean isOpen() {
        return this == WAITING || this == READY;
    }
}
