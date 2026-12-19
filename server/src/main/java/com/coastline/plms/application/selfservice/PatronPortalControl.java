package com.coastline.plms.application.selfservice;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.loan.LoanLookup;
import com.coastline.plms.application.loan.RenewLoanControl;
import com.coastline.plms.application.reservation.ReservationControl;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.application.sync.SyncControl;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.catalog.MediaItemData;
import com.coastline.plms.domain.catalog.MediaKind;
import com.coastline.plms.domain.fine.Fine;
import com.coastline.plms.domain.fine.FineKind;
import com.coastline.plms.domain.fine.Money;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanRules;
import com.coastline.plms.domain.loan.PatronStanding;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.patron.PatronStatus;
import com.coastline.plms.domain.reservation.Reservation;
import com.coastline.plms.domain.reservation.ReservationStatus;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.FineRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import com.coastline.plms.infrastructure.persistence.ReservationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Patron self-service (FR-8, NFR-33): UC-20 View My Account, UC-6 Search Catalog for a patron (without data of other
 * patrons), UC-10 Renew Loan and UC-11 Reserve Media Item by the patron. Every answer contains only data of the patron
 * of the session; the changes are made with the rules of the librarian's controls and reach the devices of the
 * librarian through the synchronisation.
 */
@Service
public class PatronPortalControl {

    public static final int PAGE = 50;

    private final LibraryRepository libraries;
    private final PatronRepository patrons;
    private final LoanRepository loans;
    private final ReservationRepository reservations;
    private final FineRepository fines;
    private final CatalogRepository catalog;
    private final CatalogControl catalogControl;
    private final LoanLookup lookup;
    private final ReservationControl reservationControl;
    private final RenewLoanControl renewControl;
    private final SyncControl sync;
    private final LibraryClock clock;

    public PatronPortalControl(LibraryRepository libraries, PatronRepository patrons, LoanRepository loans,
            ReservationRepository reservations, FineRepository fines, CatalogRepository catalog,
            CatalogControl catalogControl, LoanLookup lookup, ReservationControl reservationControl,
            RenewLoanControl renewControl, SyncControl sync, LibraryClock clock) {
        this.libraries = libraries;
        this.patrons = patrons;
        this.loans = loans;
        this.reservations = reservations;
        this.fines = fines;
        this.catalog = catalog;
        this.catalogControl = catalogControl;
        this.lookup = lookup;
        this.reservationControl = reservationControl;
        this.renewControl = renewControl;
        this.sync = sync;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ UC-20

    public record LoanView(UUID id, UUID mediaItemId, String title, String copy, LocalDate loanDate,
            LocalDate dueDate, int renewalCount, int maxRenewals, boolean overdue, long daysOverdue,
            boolean canRenew, String renewRefusal, String renewHint, LocalDate dueAfterRenewal) {
    }

    public record ReservationView(UUID id, UUID mediaItemId, String title, ReservationStatus status, int position,
            LocalDate requestDate, LocalDate holdExpiryDate) {
    }

    public record FineView(UUID id, String description, BigDecimal amount, BigDecimal outstanding, String status,
            LocalDate issueDate) {
    }

    public record Account(String name, String email, PatronStatus status, String libraryName, boolean blocked,
            String blockedBecause, List<LoanView> loans, List<ReservationView> reservations, List<FineView> fines,
            BigDecimal owed, String owedText) {
    }

    @Transactional(readOnly = true)
    public Account account(CurrentUser user) {
        CommandContext ctx = readContext(user);
        Patron p = requirePatron(ctx);
        PatronStanding standing = lookup.standing(ctx, p);
        LocalDate today = LoanLookup.today(ctx);
        List<LoanView> loanViews = loans.activeOfPatron(ctx.libraryId(), p.id()).stream()
                .sorted(Comparator.comparing(Loan::dueDate))
                .map(l -> loanView(ctx, l, standing, today))
                .toList();
        List<ReservationView> resViews = reservations.openOfPatron(ctx.libraryId(), p.id()).stream()
                .sorted(Comparator.comparing(Reservation::requestedAt))
                .map(r -> new ReservationView(r.id(), r.mediaItemId(), title(ctx, r.mediaItemId()), r.status(),
                        r.status() == ReservationStatus.WAITING ? reservationControl.positionOf(ctx, r) : 0,
                        r.requestDate(), r.holdExpiryDate()))
                .toList();
        List<Fine> open = fines.openOfPatron(ctx.libraryId(), p.id());
        List<FineView> fineViews = open.stream()
                .sorted(Comparator.comparing(Fine::issueDate))
                .map(f -> new FineView(f.id(), fineText(ctx, f), f.amount(), f.owed(), label(f.status().name()),
                        f.issueDate()))
                .toList();
        BigDecimal owed = open.stream().map(Fine::owed).reduce(BigDecimal.ZERO, BigDecimal::add);
        String libraryName = libraries.findById(ctx.libraryId()).map(l -> l.name()).orElse("");
        return new Account(p.data().name(), p.data().email(), p.status(), libraryName, standing.blocked(),
                standing.blocked() ? standing.blockedBecause() : null, loanViews, resViews, fineViews, owed,
                Money.format(owed));
    }

    private LoanView loanView(CommandContext ctx, Loan l, PatronStanding standing, LocalDate today) {
        String refusal = null;
        String hint = null;
        LocalDate after = null;
        try {
            after = renewCheck(ctx, l, standing);
        } catch (DomainException e) {
            refusal = e.getMessage();
            hint = e.hint();
        }
        String label = catalogControl.copyLabel(ctx.libraryId(), l.mediaItemId(), l.copyId());
        String title = title(ctx, l.mediaItemId());
        return new LoanView(l.id(), l.mediaItemId(), title, label.startsWith(title) ? label.substring(title.length())
                .replaceAll("[()]", "").trim() : label, l.loanDate(), l.dueDate(), l.renewalCount(),
                l.terms().maxRenewals(), l.isOverdue(today), l.daysLate(today), refusal == null, refusal, hint, after);
    }

    /** UC-10 for the patron: the rules of FR-33, said to the patron. */
    private LocalDate renewCheck(CommandContext ctx, Loan l, PatronStanding standing) {
        String due = l.dueDate().format(LoanRules.DATE);
        int max = l.terms().maxRenewals();
        if (l.renewalCount() >= max) {
            throw new DomainException(ErrorCode.RENEWAL_NOT_ALLOWED,
                    max == 0 ? "The library does not renew loans."
                            : "This loan has been renewed the maximum number of times (" + max + ").",
                    "Please return it by " + due + ".");
        }
        if (reservationControl.isWaitingFor(ctx, l.mediaItemId())) {
            throw new DomainException(ErrorCode.RENEWAL_NOT_ALLOWED, "Another patron has reserved this item.",
                    "Please return it by " + due + ", so that it can be lent to the next patron.");
        }
        if (standing.blocked()) {
            throw new DomainException(ErrorCode.PATRON_BLOCKED, "Your account is blocked: " + standing.blockedBecause()
                    + ".", "Please return the overdue items and pay the fines at the library.");
        }
        return LoanRules.renew(l, standing, false);
    }

    /** UC-10 by the patron. */
    public void renew(CurrentUser user, UUID loanId) {
        sync.change(user.libraryId(), user, ctx -> {
            Patron p = requirePatron(ctx);
            Loan l = loans.find(ctx.libraryId(), loanId).filter(x -> x.patronId().equals(p.id()) && x.isActive())
                    .orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND, "You have no such loan.",
                            "Reload “My account”."));
            renewCheck(ctx, l, lookup.standing(ctx, p));
            renewControl.renew(ctx, loanId);
            return null;
        });
    }

    // ------------------------------------------------------------------ UC-6 for a patron

    public record CatalogEntry(UUID id, MediaKind kind, String title, String creator, Integer year, String coverImage,
            int copies, int available) {
    }

    public record CatalogPage(List<CatalogEntry> items, int total) {
    }

    @Transactional(readOnly = true)
    public CatalogPage search(CurrentUser user, String query, MediaKind kind, boolean availableOnly) {
        CommandContext ctx = readContext(user);
        requirePatron(ctx);
        Map<UUID, List<Copy>> copies = catalog.copiesChangedSince(ctx.libraryId(), 0, Long.MAX_VALUE,
                Integer.MAX_VALUE).stream().filter(c -> !c.isDeleted()).collect(Collectors.groupingBy(Copy::mediaItemId));
        String q = fold(query == null ? "" : query.trim());
        List<CatalogEntry> all = catalog.itemsChangedSince(ctx.libraryId(), 0, Long.MAX_VALUE, Integer.MAX_VALUE)
                .stream()
                .filter(i -> !i.isDeleted())
                .filter(i -> kind == null || i.data().kind() == kind)
                .filter(i -> q.isEmpty() || matches(i.data(), q))
                .map(i -> entry(i, copies.getOrDefault(i.id(), List.of())))
                .filter(e -> !availableOnly || e.available() > 0)
                .sorted(Comparator.comparing((CatalogEntry e) -> fold(e.title())))
                .toList();
        return new CatalogPage(all.subList(0, Math.min(PAGE, all.size())), all.size());
    }

    public record CopyView(int number, String status) {
    }

    /** What the patron may know about an item: no borrowers, no other patrons (UC-6 step 4). */
    public record ItemView(UUID id, MediaKind kind, String title, String creator, Integer year, String genre,
            String publisher, Integer pages, Integer runtimeMinutes, String language, String isbn, String synopsis,
            String coverImage, String metadataSource, List<CopyView> copies, int available, int waiting,
            ReservationView myReservation, LocalDate myLoanDueDate, boolean canReserve, String reserveRefusal,
            String reserveHint) {
    }

    @Transactional(readOnly = true)
    public ItemView item(CurrentUser user, UUID itemId) {
        CommandContext ctx = readContext(user);
        Patron p = requirePatron(ctx);
        MediaItem item = requireItem(ctx, itemId);
        MediaItemData d = item.data();
        List<Copy> copies = catalog.copiesOf(ctx.libraryId(), itemId);
        List<CopyView> copyViews = new ArrayList<>();
        for (int i = 0; i < copies.size(); i++) {
            copyViews.add(new CopyView(i + 1, statusText(copies.get(i).status())));
        }
        int available = (int) copies.stream().filter(c -> c.status() == CopyStatus.AVAILABLE).count();
        Optional<Reservation> mine = reservations.openOf(ctx.libraryId(), p.id(), itemId);
        ReservationView myRes = mine.map(r -> new ReservationView(r.id(), itemId, d.title(), r.status(),
                r.status() == ReservationStatus.WAITING ? reservationControl.positionOf(ctx, r) : 0, r.requestDate(),
                r.holdExpiryDate())).orElse(null);
        Optional<Loan> myLoan = loans.activeOfPatron(ctx.libraryId(), p.id()).stream()
                .filter(l -> l.mediaItemId().equals(itemId)).findFirst();
        String refusal = null;
        String hint = null;
        try {
            reserveCheck(p, d.title(), available > 0, myLoan.isPresent(), myRes);
        } catch (DomainException e) {
            refusal = e.getMessage();
            hint = e.hint();
        }
        var meta = d.onlineMetadata();
        return new ItemView(item.id(), d.kind(), d.title(), creator(d), d.year(), d.genre(), d.publisher(),
                d.pageCount(), d.runtimeMinutes(), d.language(), d.isbn(), meta == null ? null : meta.synopsis(),
                meta == null ? null : meta.coverImage(), meta == null || meta.source() == null ? null
                        : meta.source().name(), copyViews, available,
                reservations.waitingFor(ctx.libraryId(), itemId).size(), myRes,
                myLoan.map(Loan::dueDate).orElse(null), refusal == null, refusal, hint);
    }

    /** UC-11 for the patron: the rules of FR-37, said to the patron. */
    private static void reserveCheck(Patron p, String title, boolean available, boolean hasLoan,
            ReservationView mine) {
        if (p.status() == PatronStatus.DEACTIVATED) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, "Your patron account is deactivated.",
                    "Please contact the library.");
        }
        if (hasLoan) {
            throw new DomainException(ErrorCode.RESERVATION_NOT_ALLOWED, "You have “" + title + "” on loan.",
                    "You can renew the loan on “My account”.");
        }
        if (mine != null && mine.status() == ReservationStatus.READY) {
            throw new DomainException(ErrorCode.RESERVATION_NOT_ALLOWED, "A copy of “" + title + "” is held for you.",
                    "Collect it at the library"
                            + (mine.holdExpiryDate() == null ? "." : " by " + mine.holdExpiryDate().format(LoanRules.DATE)
                                    + "."));
        }
        if (mine != null) {
            throw new DomainException(ErrorCode.RESERVATION_NOT_ALLOWED, "You have already reserved “" + title
                    + "” (number " + mine.position() + " in the queue).", "“My account” shows your place in the queue.");
        }
        if (available) {
            throw new DomainException(ErrorCode.RESERVATION_NOT_ALLOWED, "A copy of “" + title + "” is available.",
                    "Ask the librarian to lend it to you.");
        }
    }

    /** UC-11 by the patron: the patron joins the queue (FR-36). */
    public ReservationView reserve(CurrentUser user, UUID itemId) {
        return sync.change(user.libraryId(), user, ctx -> {
            Patron p = requirePatron(ctx);
            MediaItem item = requireItem(ctx, itemId);
            boolean available = catalog.copiesOf(ctx.libraryId(), itemId).stream()
                    .anyMatch(c -> c.status() == CopyStatus.AVAILABLE);
            boolean hasLoan = loans.activeOfPatron(ctx.libraryId(), p.id()).stream()
                    .anyMatch(l -> l.mediaItemId().equals(itemId));
            ReservationView mine = reservations.openOf(ctx.libraryId(), p.id(), itemId)
                    .map(r -> new ReservationView(r.id(), itemId, item.data().title(), r.status(),
                            reservationControl.positionOf(ctx, r), r.requestDate(), r.holdExpiryDate()))
                    .orElse(null);
            reserveCheck(p, item.data().title(), available, hasLoan, mine);
            UUID id = UUID.randomUUID();
            reservationControl.reserve(ctx, id, itemId, p.id());
            Reservation r = reservations.find(ctx.libraryId(), id).orElseThrow();
            return new ReservationView(id, itemId, item.data().title(), r.status(),
                    reservationControl.positionOf(ctx, r), r.requestDate(), r.holdExpiryDate());
        });
    }

    /** UC-11 3a by the patron: only the own reservation. */
    public void cancelReservation(CurrentUser user, UUID reservationId) {
        sync.change(user.libraryId(), user, ctx -> {
            Patron p = requirePatron(ctx);
            reservations.find(ctx.libraryId(), reservationId).filter(r -> r.patronId().equals(p.id()))
                    .orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND, "You have no such reservation.",
                            "Reload “My account”."));
            reservationControl.cancel(ctx, reservationId);
            return null;
        });
    }

    // ------------------------------------------------------------------ helpers

    private CommandContext readContext(CurrentUser user) {
        return new CommandContext(user, clock.now(user.libraryId()), () -> {
            throw new IllegalStateException("read only");
        });
    }

    /** NFR-33: only the patron of the session, and only while the library allows self-service (FR-8). */
    private Patron requirePatron(CommandContext ctx) {
        CurrentUser user = ctx.user();
        if (!user.isPatron() || user.patronId() == null) {
            throw new DomainException(ErrorCode.FORBIDDEN, "This is only for patrons.", "Log in as a patron.");
        }
        if (!libraries.patronSelfService(ctx.libraryId())) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, "Your library has turned patron self-service off.",
                    "Ask the librarian.");
        }
        return patrons.find(ctx.libraryId(), user.patronId()).orElseThrow(() -> new DomainException(
                ErrorCode.NOT_FOUND, "Your patron record does not exist any more.", "Ask the librarian."));
    }

    private MediaItem requireItem(CommandContext ctx, UUID id) {
        return catalog.findItem(ctx.libraryId(), id).filter(m -> !m.isDeleted()).orElseThrow(() -> new DomainException(
                ErrorCode.NOT_FOUND, "The item is not in the catalog (any more).", "Search the catalog again."));
    }

    private String title(CommandContext ctx, UUID itemId) {
        return catalog.findItem(ctx.libraryId(), itemId).map(i -> i.data().title()).orElse("(removed item)");
    }

    private String fineText(CommandContext ctx, Fine f) {
        String what = f.kind() == FineKind.LATE_RETURN ? "Late return" : "Replacement";
        return f.loanId() == null ? what
                : loans.find(ctx.libraryId(), f.loanId())
                        .map(l -> what + " of " + catalogControl.copyLabel(ctx.libraryId(), l.mediaItemId(), l.copyId()))
                        .orElse(what);
    }

    private static CatalogEntry entry(MediaItem i, List<Copy> copies) {
        return new CatalogEntry(i.id(), i.data().kind(), i.data().title(), creator(i.data()), i.data().year(),
                i.data().onlineMetadata() == null ? null : i.data().onlineMetadata().coverImage(), copies.size(),
                (int) copies.stream().filter(c -> c.status() == CopyStatus.AVAILABLE).count());
    }

    private static boolean matches(MediaItemData d, String q) {
        List<String> fields = new ArrayList<>(List.of(d.title(), creator(d), nz(d.genre()), nz(d.isbn())));
        fields.addAll(d.tags());
        return fields.stream().anyMatch(f -> fold(f).contains(q));
    }

    private static String creator(MediaItemData d) {
        return d.kind() == MediaKind.BOOK ? String.join(", ", d.authors()) : nz(d.director());
    }

    private static String statusText(CopyStatus s) {
        return switch (s) {
            case AVAILABLE -> "Available";
            case ON_LOAN -> "On loan";
            case HELD -> "Held for a reservation";
            case LOST -> "Lost";
        };
    }

    private static String label(String enumName) {
        return (enumName.charAt(0) + enumName.substring(1).toLowerCase(Locale.ROOT)).replace('_', ' ');
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    static String fold(String s) {
        return Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .replace('ı', 'i');
    }
}
