package com.coastline.plms.application.loan;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.EntityChange;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import org.springframework.stereotype.Component;

/** Changed loans for the synchronisation (type "loan"). */
@Component
public class LoanChangeSource implements ChangeSource {

    private final LoanRepository loans;

    public LoanChangeSource(LoanRepository loans) {
        this.loans = loans;
    }

    @Override
    public List<EntityChange> changesSince(UUID libraryId, long since, long upTo, int limit) {
        return loans.changedSince(libraryId, since, upTo, limit).stream()
                .map(c -> new EntityChange("loan", c.loan().id(), c.loan().version(), c.cancelled(),
                        LoanView.of(c.loan())))
                .toList();
    }
}
