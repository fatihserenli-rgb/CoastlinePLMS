package com.coastline.plms.domain.catalog;

import java.util.Optional;

/** International Standard Book Number: 10 or 13 characters with a check digit. */
public final class Isbn {

    private Isbn() {
    }

    /**
     * Removes spaces and hyphens and checks length and check digit. Returns the normalised ISBN, or empty if the
     * value is not a valid ISBN.
     */
    public static Optional<String> normalize(String raw) {
        if (raw == null) {
            return Optional.empty();
        }
        String s = raw.replaceAll("[\\s-]", "").toUpperCase(java.util.Locale.ROOT);
        if (s.matches("\\d{13}") && valid13(s)) {
            return Optional.of(s);
        }
        if (s.matches("\\d{9}[\\dX]") && valid10(s)) {
            return Optional.of(s);
        }
        return Optional.empty();
    }

    private static boolean valid13(String s) {
        int sum = 0;
        for (int i = 0; i < 12; i++) {
            sum += (s.charAt(i) - '0') * (i % 2 == 0 ? 1 : 3);
        }
        return (10 - sum % 10) % 10 == s.charAt(12) - '0';
    }

    private static boolean valid10(String s) {
        int sum = 0;
        for (int i = 0; i < 10; i++) {
            char c = s.charAt(i);
            int v = c == 'X' ? 10 : c - '0';
            sum += v * (10 - i);
        }
        return sum % 11 == 0;
    }
}
