package com.coastline.plms.application.loan;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanTerms;

/** The form in which loans are sent to the devices (type "loan"). */
public record LoanView(UUID id, UUID copyId, UUID mediaItemId, UUID patronId, LocalDate loanDate, LocalDate dueDate,
        LocalDate returnDate, int renewalCount, boolean lost, LoanTerms terms, Instant createdAt, Instant updatedAt,
        long version) {

    public static LoanView of(Loan l) {
        return new LoanView(l.id(), l.copyId(), l.mediaItemId(), l.patronId(), l.loanDate(), l.dueDate(),
                l.returnDate(), l.renewalCount(), l.lost(), l.terms(), l.createdAt(), l.updatedAt(), l.version());
    }
}
