package com.coastline.plms.application.fine;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.FineKind;
import com.coastline.plms.domain.fine.FineStatus;

/** The form in which fines are sent to the devices (type "fine"), with their payments. */
public record FineView(UUID id, UUID patronId, UUID loanId, FineKind kind, BigDecimal amount,
        BigDecimal outstandingAmount, LocalDate issueDate, FineStatus status, String waiverReason, LocalDate closedDate,
        List<PaymentView> payments, Instant createdAt, Instant updatedAt, long version) {

    public record PaymentView(UUID id, LocalDate date, BigDecimal amount) {
    }

    public static FineView of(Fine f) {
        return new FineView(f.id(), f.patronId(), f.loanId(), f.kind(), f.amount(), f.outstandingAmount(),
                f.issueDate(), f.status(), f.waiverReason(), f.closedDate(),
                f.payments().stream().map(p -> new PaymentView(p.id(), p.date(), p.amount())).toList(), f.createdAt(),
                f.updatedAt(), f.version());
    }
}
