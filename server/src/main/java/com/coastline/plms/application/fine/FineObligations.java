package com.coastline.plms.application.fine;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.patron.ObligationSource;
import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.FineKind;
import com.coastline.plms.domain.fine.Money;
import com.coastline.plms.domain.patron.OpenObligations;
import com.coastline.plms.infrastructure.persistence.FineRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import org.springframework.stereotype.Component;

/** FR-7: unpaid fines prevent the deactivation ("Late return of Dune (copy 1): 6,00 TL outstanding"). */
@Component
public class FineObligations implements ObligationSource {

    private final FineRepository fines;
    private final LoanRepository loans;
    private final CatalogControl catalog;

    public FineObligations(FineRepository fines, LoanRepository loans, CatalogControl catalog) {
        this.fines = fines;
        this.loans = loans;
        this.catalog = catalog;
    }

    @Override
    public OpenObligations obligationsOf(UUID libraryId, UUID patronId) {
        List<String> open = fines.openOfPatron(libraryId, patronId).stream().map(f -> describe(libraryId, f)).toList();
        return new OpenObligations(List.of(), open);
    }

    private String describe(UUID libraryId, Fine f) {
        String what = f.kind() == FineKind.LATE_RETURN ? "Late return" : "Replacement";
        String of = f.loanId() == null ? ""
                : loans.find(libraryId, f.loanId())
                        .map(l -> " of " + catalog.copyLabel(libraryId, l.mediaItemId(), l.copyId())).orElse("");
        return what + of + ": " + Money.format(f.outstandingAmount()) + " outstanding";
    }
}
