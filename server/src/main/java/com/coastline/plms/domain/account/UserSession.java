package com.coastline.plms.domain.account;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * A login of a user on one device (class Device of the analysis model). The session stays valid while the
 * device is used at least once within {@link #LIFETIME}, so that an installed app stays logged in.
 * Logging out (FR-72) or signing the device out (FR-82, step 13) revokes it.
 */
public record UserSession(
        UUID id,
        UUID userId,
        UUID libraryId,
        String tokenHash,
        String deviceName,
        String platform,
        Instant createdAt,
        Instant lastSeenAt,
        Instant expiresAt,
        Instant revokedAt,
        /** LIBRARIAN or PATRON (FR-8) */
        String role,
        UUID patronId) {

    public static final Duration LIFETIME = Duration.ofDays(90);

    public static UserSession open(UUID userId, UUID libraryId, String tokenHash, String deviceName, String platform,
            Instant now) {
        return open(userId, libraryId, tokenHash, deviceName, platform, now, "LIBRARIAN", null);
    }

    public static UserSession open(UUID userId, UUID libraryId, String tokenHash, String deviceName, String platform,
            Instant now, String role, UUID patronId) {
        return new UserSession(UUID.randomUUID(), userId, libraryId, tokenHash, deviceName, platform, now, now,
                now.plus(LIFETIME), null, role, patronId);
    }

    public boolean isActive(Instant now) {
        return revokedAt == null && now.isBefore(expiresAt);
    }
}
