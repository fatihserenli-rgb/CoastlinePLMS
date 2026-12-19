package com.coastline.plms.domain.patron;

import java.util.Map;
import java.util.regex.Pattern;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.account.EmailAddress;

/**
 * Rules for patrons (FR-4 – FR-7, UC-2). The devices check the same rules (client/src/patrons/patronRules.ts).
 */
public final class PatronRules {

    private static final Pattern EMAIL = Pattern.compile("[^\\s@]+@[^\\s@]+\\.[^\\s@]+");
    private static final Pattern PHONE = Pattern.compile("[0-9 +()./-]+");

    private PatronRules() {
    }

    /** FR-4, UC-2 step 3: a name and at least one contact detail. Returns the cleaned data. */
    public static PatronData clean(PatronData d) {
        String name = text(d.name(), 200);
        if (name == null) {
            throw invalid("name", "The name is missing.");
        }
        String email = text(d.email(), 254);
        String phone = text(d.phone(), 30);
        if (email == null && phone == null) {
            throw invalid("contact", "Enter an e-mail address or a phone number (at least one).");
        }
        if (email != null) {
            if (!EMAIL.matcher(email).matches()) {
                throw invalid("email", "\"" + email + "\" is not a valid e-mail address.");
            }
            email = EmailAddress.normalize(email);
        }
        if (phone != null) {
            long digits = phone.chars().filter(Character::isDigit).count();
            if (!PHONE.matcher(phone).matches() || digits < 7 || digits > 15) {
                throw invalid("phone", "\"" + phone + "\" is not a valid phone number.");
            }
        }
        return new PatronData(name, email, phone);
    }

    /**
     * FR-6, FR-7: a patron with an active loan or an unpaid fine cannot be deactivated; the refusal lists them.
     */
    public static void checkCanDeactivate(Patron patron, OpenObligations open) {
        if (open.isEmpty()) {
            return;
        }
        StringBuilder what = new StringBuilder();
        if (!open.loans().isEmpty()) {
            what.append(count(open.loans().size(), "active loan"));
        }
        if (!open.fines().isEmpty()) {
            what.append(what.isEmpty() ? "" : " and ").append(count(open.fines().size(), "unpaid fine"));
        }
        throw new DomainException(ErrorCode.NOT_ALLOWED,
                patron.data().name() + " cannot be deactivated: " + what + ".",
                "Record the return of the loans and the payment (or waiver) of the fines first.",
                Map.of("loans", open.loans(), "fines", open.fines()));
    }

    /** NFR-26: the name of a patron whose personal data was deleted. */
    public static final String ERASED_NAME = "Deleted patron";
    /** What the history says instead of the name of such a patron. */
    public static final String ERASED_IN_TEXT = "a deleted patron";

    public static boolean isErased(Patron p) {
        return ERASED_NAME.equals(p.data().name()) && p.data().email() == null && p.data().phone() == null;
    }

    /** NFR-26: personal data is needed while the patron has loans or fines; it can be deleted afterwards. */
    public static void checkCanErase(Patron patron, OpenObligations open) {
        if (open.isEmpty()) {
            return;
        }
        StringBuilder what = new StringBuilder();
        if (!open.loans().isEmpty()) {
            what.append(count(open.loans().size(), "active loan"));
        }
        if (!open.fines().isEmpty()) {
            what.append(what.isEmpty() ? "" : " and ").append(count(open.fines().size(), "unpaid fine"));
        }
        throw new DomainException(ErrorCode.NOT_ALLOWED,
                "The personal data of " + patron.data().name() + " cannot be deleted yet: " + what + ".",
                "Record the return of the loans and the payment (or waiver) of the fines first.",
                Map.of("loans", open.loans(), "fines", open.fines()));
    }

    private static String count(int n, String what) {
        return n + " " + what + (n == 1 ? "" : "s");
    }

    private static String text(String s, int max) {
        if (s == null || s.isBlank()) {
            return null;
        }
        String t = s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static DomainException invalid(String field, String message) {
        return new DomainException(ErrorCode.VALIDATION, message, "Correct the entry and save again.",
                Map.of("field", field));
    }
}
