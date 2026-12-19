package com.coastline.plms.application.loan;

import java.time.LocalDate;
import java.util.UUID;

import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.PatronStanding;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.library.LibraryPolicy;
import com.coastline.plms.infrastructure.persistence.FineRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import org.springframework.stereotype.Component;

/** What the lending controls look up: loans, patrons, the standing of a patron and the date of the library. */
@Component
public class LoanLookup {

    private final LoanRepository loans;
    private final PatronRepository patrons;
    private final FineRepository fines;
    private final LibraryRepository libraries;

    LoanLookup(LoanRepository loans, PatronRepository patrons, FineRepository fines, LibraryRepository libraries) {
        this.loans = loans;
        this.patrons = patrons;
        this.fines = fines;
        this.libraries = libraries;
    }

    public static LocalDate today(CommandContext ctx) {
        return LocalDate.ofInstant(ctx.now(), LibraryClock.ZONE);
    }

    public Loan requireLoan(CommandContext ctx, UUID id) {
        return loans.find(ctx.libraryId(), id).orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND,
                "The loan does not exist.", "Reload the loans."));
    }

    public Patron requirePatron(CommandContext ctx, UUID id) {
        return patrons.find(ctx.libraryId(), id).orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND,
                "The patron does not exist.", "Reload the patron list."));
    }

    /**
     * Active and overdue loans and unpaid fines of the patron on the date of the library, with the blocking
     * threshold of the current policy (FR-28, FR-44, decision 6).
     */
    public PatronStanding standing(CommandContext ctx, Patron patron) {
        LibraryPolicy policy = libraries.findPolicy(ctx.libraryId()).orElseThrow();
        return PatronStanding.of(patron, loans.activeOfPatron(ctx.libraryId(), patron.id()),
                fines.openOfPatron(ctx.libraryId(), patron.id()), today(ctx), policy.blockingThreshold());
    }
}
