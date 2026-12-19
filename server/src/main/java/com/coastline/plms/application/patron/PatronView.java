package com.coastline.plms.application.patron;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.patron.PatronStatus;

/** The form in which patrons are sent to the devices. */
public record PatronView(UUID id, String name, String email, String phone, PatronStatus status,
        LocalDate registrationDate, Instant createdAt, Instant updatedAt, long version) {

    public static PatronView of(Patron p) {
        return new PatronView(p.id(), p.data().name(), p.data().email(), p.data().phone(), p.status(),
                p.registrationDate(), p.createdAt(), p.updatedAt(), p.version());
    }
}
