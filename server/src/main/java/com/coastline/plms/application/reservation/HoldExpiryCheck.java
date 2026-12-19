package com.coastline.plms.application.reservation;

import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.LibraryCheck;
import org.springframework.stereotype.Component;

/** FR-39: Ready reservations whose hold has expired (see {@link ReservationControl#expireHolds}). */
@Component
public class HoldExpiryCheck implements LibraryCheck {

    private final ReservationControl reservations;

    public HoldExpiryCheck(ReservationControl reservations) {
        this.reservations = reservations;
    }

    @Override
    public boolean due(UUID libraryId, LocalDate today) {
        return reservations.hasExpiredHolds(libraryId, today);
    }

    @Override
    public void run(CommandContext ctx) {
        reservations.expireHolds(ctx);
    }
}
