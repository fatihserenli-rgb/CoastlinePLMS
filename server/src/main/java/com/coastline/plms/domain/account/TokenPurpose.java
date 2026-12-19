package com.coastline.plms.domain.account;

import java.time.Duration;

/** Purposes of the single-use links that are sent by e-mail. */
public enum TokenPurpose {
    /** Confirms the e-mail address after registration (FR-70). */
    VERIFY_EMAIL(Duration.ofHours(24)),
    /** Lets a user choose a new password (FR-71: valid for 30 minutes). */
    RESET_PASSWORD(Duration.ofMinutes(30)),
    /** Lets a patron create the login of patron self-service (FR-8; step 15). */
    INVITE(Duration.ofDays(7));

    private final Duration validity;

    TokenPurpose(Duration validity) {
        this.validity = validity;
    }

    public Duration validity() {
        return validity;
    }
}
