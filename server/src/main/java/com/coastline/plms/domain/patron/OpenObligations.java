package com.coastline.plms.domain.patron;

import java.util.ArrayList;
import java.util.List;

/**
 * What a patron still owes the library: active loans and unpaid fines, each as a short description such as
 * "Dune (copy 1), due 15.11.2026" (FR-7). Loans come with step 7, fines with step 8.
 */
public record OpenObligations(List<String> loans, List<String> fines) {

    public static final OpenObligations NONE = new OpenObligations(List.of(), List.of());

    public OpenObligations {
        loans = List.copyOf(loans);
        fines = List.copyOf(fines);
    }

    public boolean isEmpty() {
        return loans.isEmpty() && fines.isEmpty();
    }

    public OpenObligations plus(OpenObligations other) {
        List<String> l = new ArrayList<>(loans);
        l.addAll(other.loans);
        List<String> f = new ArrayList<>(fines);
        f.addAll(other.fines);
        return new OpenObligations(l, f);
    }
}
