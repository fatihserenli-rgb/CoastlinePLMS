package com.coastline.plms.domain.account;

import java.util.Locale;

/** E-mail addresses are compared without surrounding spaces and without case. */
public final class EmailAddress {

    private EmailAddress() {
    }

    public static String normalize(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
