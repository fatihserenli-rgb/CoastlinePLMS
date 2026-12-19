package com.coastline.plms.domain.fine;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Amounts in Turkish lira with two decimals, shown as "6,00 TL" (NFR-4; client: formatAmount in lib/format.ts). */
public final class Money {

    public static final BigDecimal ZERO = new BigDecimal("0.00");

    private Money() {
    }

    public static BigDecimal of(BigDecimal amount) {
        return amount == null ? ZERO : amount.setScale(2, RoundingMode.HALF_UP);
    }

    public static String format(BigDecimal amount) {
        return of(amount).toPlainString().replace('.', ',') + " TL";
    }
}
