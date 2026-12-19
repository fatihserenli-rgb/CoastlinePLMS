package com.coastline.plms.application.reservation;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.infrastructure.persistence.ReservationRepository;
import org.springframework.stereotype.Component;

/** Changed reservations for the synchronisation (type "reservation"). */
@Component
public class ReservationChangeSource implements ChangeSource {

    private final ReservationRepository reservations;

    public ReservationChangeSource(ReservationRepository reservations) {
        this.reservations = reservations;
    }

    @Override
    public List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit) {
        return reservations.changedSince(libraryId, since, upTo, limit).stream()
                .map(r -> new EntityChange("reservation", r.id(), r.version(), false, ReservationView.of(r)))
                .toList();
    }
}
