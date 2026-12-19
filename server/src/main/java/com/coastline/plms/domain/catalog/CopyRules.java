package com.coastline.plms.domain.catalog;

import java.util.Collection;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;

/**
 * Rules for the life cycle of a copy (state machine, Figure 3.13). The client checks the same rules
 * (client/src/catalog/copyRules.ts).
 */
public final class CopyRules {

    private CopyRules() {
    }

    /** FR-16, FR-17: a copy on loan or held for a patron cannot be removed. */
    public static void checkRemovable(Copy copy) {
        switch (copy.status()) {
            case ON_LOAN -> throw notAllowed("The copy is on loan and cannot be removed.",
                    "Record the return of the copy first.");
            case HELD -> throw notAllowed("The copy is held for a reservation and cannot be removed.",
                    "Lend the copy to the waiting patron or cancel the reservation first.");
            default -> {
                // Available and Lost copies may be removed (a lost copy is "written off")
            }
        }
    }

    /**
     * FR-16, FR-17: a media item can be removed only if none of its copies is on loan or held, and nobody is waiting
     * for it (step 8).
     */
    public static void checkRemovable(MediaItem item, Collection<Copy> copies, int openReservations) {
        for (Copy c : copies) {
            if (c.status() == CopyStatus.ON_LOAN) {
                throw notAllowed("“" + item.data().title() + "” has a copy on loan and cannot be removed.",
                        "Record the return of the copy first.");
            }
            if (c.status() == CopyStatus.HELD) {
                throw notAllowed("“" + item.data().title() + "” has a copy held for a reservation and cannot be removed.",
                        "Lend the copy to the waiting patron or cancel the reservation first.");
            }
        }
        if (openReservations > 0) {
            throw notAllowed("“" + item.data().title() + "” has " + openReservations + " open reservation"
                    + (openReservations == 1 ? "" : "s") + " and cannot be removed.",
                    "Cancel the reservations first.");
        }
    }

    /**
     * FR-34: a copy on the shelf can be recorded as lost (e.g. it cannot be found at home). A copy that is lost
     * during a loan is recorded when the loan ends (step 7, with a replacement fine).
     */
    public static void checkCanMarkLost(Copy copy) {
        switch (copy.status()) {
            case LOST -> throw notAllowed("The copy is already recorded as lost.", "Mark it as found if it is back.");
            case ON_LOAN -> throw notAllowed("The copy is on loan.",
                    "Record the loss when the loan ends (Return copy → lost).");
            case HELD -> throw notAllowed("The copy is held for a reservation.",
                    "Cancel the reservation first, or lend the copy.");
            default -> {
            }
        }
    }

    /** Figure 3.13: Lost → Available ("found"). */
    public static void checkCanMarkFound(Copy copy) {
        if (copy.status() != CopyStatus.LOST) {
            throw notAllowed("Only a lost copy can be marked as found.", "Check the status of the copy.");
        }
    }

    private static DomainException notAllowed(String message, String hint) {
        return new DomainException(ErrorCode.NOT_ALLOWED, message, hint);
    }
}
