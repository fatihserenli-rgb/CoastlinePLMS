package com.coastline.plms.domain.account;

import java.time.Instant;
import java.util.UUID;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;

/** A single-use link sent by e-mail. Only the hash of the secret part of the link is stored. */
public record AccountToken(UUID id, UUID userId, TokenPurpose purpose, String tokenHash, Instant createdAt,
        Instant expiresAt, Instant usedAt) {

    public static AccountToken issue(UUID userId, TokenPurpose purpose, String tokenHash, Instant now) {
        return new AccountToken(UUID.randomUUID(), userId, purpose, tokenHash, now, now.plus(purpose.validity()),
                null);
    }

    /** Checks that the link may still be used (FR-71: single use, limited validity). */
    public void checkUsable(Instant now) {
        boolean reset = purpose == TokenPurpose.RESET_PASSWORD;
        if (usedAt != null) {
            throw new DomainException(ErrorCode.TOKEN_ALREADY_USED, "This link has already been used.",
                    reset ? "Request a new password reset link." : "Your e-mail address is confirmed. You can log in.");
        }
        if (!now.isBefore(expiresAt)) {
            throw new DomainException(ErrorCode.TOKEN_EXPIRED, "This link has expired.",
                    reset ? "Request a new password reset link." : "Log in and request a new confirmation e-mail.");
        }
    }

    public AccountToken markUsed(Instant now) {
        return new AccountToken(id, userId, purpose, tokenHash, createdAt, expiresAt, now);
    }
}
