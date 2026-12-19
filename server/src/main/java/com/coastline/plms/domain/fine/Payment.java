package com.coastline.plms.domain.fine;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Class Payment of the analysis model: a payment that reduces the outstanding amount of a fine (FR-42). */
public record Payment(UUID id, UUID fineId, LocalDate date, BigDecimal amount, Instant createdAt) {
}
