package com.coastline.plms.domain.fine;

/** Enumeration FineStatus (Figure 3.7, state machine Figure 3.14). */
public enum FineStatus {
    UNPAID,
    PARTIALLY_PAID,
    PAID,
    WAIVED;

    /** Unpaid and PartiallyPaid fines are still owed (FR-7, FR-44). */
    public boolean isOpen() {
        return this == UNPAID || this == PARTIALLY_PAID;
    }
}
