package com.coastline.plms.application.loan;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.patron.ObligationSource;
import com.coastline.plms.domain.loan.LoanRules;
import com.coastline.plms.domain.patron.OpenObligations;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import org.springframework.stereotype.Component;

/** FR-7: the active loans of a patron prevent the deactivation ("Dune (copy 1), due 15.11.2026"). */
@Component
public class LoanObligations implements ObligationSource {

    private final LoanRepository loans;
    private final CatalogControl catalog;

    public LoanObligations(LoanRepository loans, CatalogControl catalog) {
        this.loans = loans;
        this.catalog = catalog;
    }

    @Override
    public OpenObligations obligationsOf(UUID libraryId, UUID patronId) {
        List<String> open = loans.activeOfPatron(libraryId, patronId).stream()
                .map(l -> catalog.copyLabel(libraryId, l.mediaItemId(), l.copyId()) + ", due "
                        + l.dueDate().format(LoanRules.DATE))
                .toList();
        return new OpenObligations(open, List.of());
    }
}
