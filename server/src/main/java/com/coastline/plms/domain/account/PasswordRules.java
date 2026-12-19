package com.coastline.plms.domain.account;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;

/** Rules for new passwords (FR-70: at least 8 characters). */
public final class PasswordRules {

    public static final int MIN_LENGTH = 8;

    private PasswordRules() {
    }

    public static void check(String password) {
        if (password == null || password.length() < MIN_LENGTH) {
            throw new DomainException(ErrorCode.PASSWORD_TOO_SHORT,
                    "The password must have at least " + MIN_LENGTH + " characters.",
                    "Choose a longer password.");
        }
    }
}
