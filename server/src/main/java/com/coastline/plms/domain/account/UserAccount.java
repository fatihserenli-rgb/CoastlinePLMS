package com.coastline.plms.domain.account;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * A person who can log in (class User of the analysis model). Immutable: every change returns a new object.
 * Contains the rule of FR-2: after three wrong passwords in a row, login is blocked for 60 seconds.
 */
public record UserAccount(
        UUID id,
        String name,
        String email,
        String passwordHash,
        Instant emailVerifiedAt,
        int failedLoginCount,
        Instant loginBlockedUntil,
        Instant createdAt) {

    public static final int MAX_FAILED_LOGINS = 3;
    public static final Duration LOGIN_BLOCK = Duration.ofSeconds(60);

    public static UserAccount register(String name, String email, String passwordHash, Instant now) {
        return new UserAccount(UUID.randomUUID(), name.trim(), EmailAddress.normalize(email), passwordHash, null, 0,
                null, now);
    }

    public boolean isEmailVerified() {
        return emailVerifiedAt != null;
    }

    public boolean isLoginBlocked(Instant now) {
        return loginBlockedUntil != null && now.isBefore(loginBlockedUntil);
    }

    /** Seconds until login is possible again (0 if not blocked). */
    public long secondsUntilUnblocked(Instant now) {
        if (!isLoginBlocked(now)) {
            return 0;
        }
        return Math.max(1, (long) Math.ceil(Duration.between(now, loginBlockedUntil).toMillis() / 1000.0));
    }

    /** A wrong password was entered; the third one in a row blocks further attempts (FR-2). */
    public UserAccount withFailedLogin(Instant now) {
        int failures = failedLoginCount + 1;
        if (failures >= MAX_FAILED_LOGINS) {
            return new UserAccount(id, name, email, passwordHash, emailVerifiedAt, 0, now.plus(LOGIN_BLOCK),
                    createdAt);
        }
        return new UserAccount(id, name, email, passwordHash, emailVerifiedAt, failures, loginBlockedUntil, createdAt);
    }

    public UserAccount withSuccessfulLogin() {
        return new UserAccount(id, name, email, passwordHash, emailVerifiedAt, 0, null, createdAt);
    }

    public UserAccount withEmailVerified(Instant now) {
        return isEmailVerified() ? this
                : new UserAccount(id, name, email, passwordHash, now, failedLoginCount, loginBlockedUntil, createdAt);
    }

    public UserAccount withPasswordHash(String newHash) {
        return new UserAccount(id, name, email, newHash, emailVerifiedAt, 0, null, createdAt);
    }
}
