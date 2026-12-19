package com.coastline.plms.application.notification;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.notification.NotificationCenter.Subject;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.LibraryCheck;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.notification.NotificationRules;
import com.coastline.plms.domain.notification.NotificationRules.Due;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import com.coastline.plms.infrastructure.persistence.NotificationRepository;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import org.springframework.stereotype.Component;

/**
 * Control object LoanMonitor of the analysis model (UC-16 Monitor Loans and Holds, steps 2 and 4): finds the loans due
 * within the reminder period (FR-50) and the overdue loans (FR-51) and issues the notifications. Runs with the other
 * checks of the library at least every hour (FR-49), before every synchronisation, and when "Run checks now" is used.
 * (Step 3 – the expired holds – is {@code HoldExpiryCheck}.)
 */
@Component
public class LoanMonitor implements LibraryCheck {

    private final LoanRepository loans;
    private final LibraryRepository libraries;
    private final PatronRepository patrons;
    private final NotificationRepository notifications;
    private final NotificationCenter center;
    private final CatalogControl catalog;

    public LoanMonitor(LoanRepository loans, LibraryRepository libraries, PatronRepository patrons,
            NotificationRepository notifications, NotificationCenter center, CatalogControl catalog) {
        this.loans = loans;
        this.libraries = libraries;
        this.patrons = patrons;
        this.notifications = notifications;
        this.center = center;
        this.catalog = catalog;
    }

    @Override
    public boolean due(UUID libraryId, LocalDate today) {
        return !pending(libraryId, today).isEmpty();
    }

    @Override
    public void run(CommandContext ctx) {
        LocalDate today = LocalDate.ofInstant(ctx.now(), com.coastline.plms.application.library.LibraryClock.ZONE);
        int reminderDays = reminderDays(ctx.libraryId());
        for (Loan loan : pending(ctx.libraryId(), today)) {
            String label = catalog.copyLabel(ctx.libraryId(), loan.mediaItemId(), loan.copyId());
            String patron = patrons.find(ctx.libraryId(), loan.patronId()).map(p -> p.data().name()).orElse("a patron");
            NotificationRules.forLoan(loan, label, patron, today, reminderDays).ifPresent(due -> center.issue(ctx, due,
                    new Subject(loan.id(), null, loan.mediaItemId(), loan.patronId())));
        }
    }

    /** The active loans that need a notification today which has not been issued yet. */
    private List<Loan> pending(UUID libraryId, LocalDate today) {
        int reminderDays = reminderDays(libraryId);
        List<Loan> candidates = loans.activeDueBy(libraryId, today.plusDays(reminderDays));
        if (candidates.isEmpty()) {
            return List.of();
        }
        List<String> keys = new ArrayList<>();
        List<Loan> withKeys = new ArrayList<>();
        for (Loan l : candidates) {
            NotificationRules.forLoan(l, "", "", today, reminderDays).map(Due::dedupKey).ifPresent(k -> {
                keys.add(k);
                withKeys.add(l);
            });
        }
        Set<String> existing = notifications.existingKeys(libraryId, keys);
        List<Loan> pending = new ArrayList<>();
        for (int i = 0; i < keys.size(); i++) {
            if (!existing.contains(keys.get(i))) {
                pending.add(withKeys.get(i));
            }
        }
        return pending;
    }

    private int reminderDays(UUID libraryId) {
        return libraries.findPolicy(libraryId).map(p -> p.reminderDays()).orElse(2);
    }
}
