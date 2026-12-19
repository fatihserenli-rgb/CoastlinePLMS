package com.coastline.plms.application.reservation;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.application.catalog.CatalogControl;
import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.application.notification.NotificationCenter;
import com.coastline.plms.application.notification.NotificationCenter.Subject;
import com.coastline.plms.application.sync.CommandContext;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.Copy;
import com.coastline.plms.domain.catalog.CopyEvent;
import com.coastline.plms.domain.catalog.CopyStatus;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.loan.LoanRules;
import com.coastline.plms.domain.notification.NotificationRules;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.reservation.Reservation;
import com.coastline.plms.domain.reservation.ReservationRules;
import com.coastline.plms.domain.reservation.ReservationStatus;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import com.coastline.plms.infrastructure.persistence.ReservationRepository;
import org.springframework.stereotype.Service;

/**
 * Control object for UC-11 Reserve Media Item and the reservation queue (FR-36 – FR-40): reserving, cancelling,
 * holding a copy that has become free for the first waiting patron (FR-31, FR-38), fulfilling the reservation when the
 * copy is lent (UC-7 step 6) and ending expired holds (FR-39). Called inside the transaction of a command.
 */
@Service
public class ReservationControl {

    private final ReservationRepository reservations;
    private final CatalogRepository catalogData;
    private final CatalogControl catalog;
    private final PatronRepository patrons;
    private final LoanRepository loans;
    private final LibraryRepository libraries;
    private final NotificationCenter notifications;

    public ReservationControl(ReservationRepository reservations, CatalogRepository catalogData,
            CatalogControl catalog, PatronRepository patrons, LoanRepository loans, LibraryRepository libraries,
            NotificationCenter notifications) {
        this.reservations = reservations;
        this.catalogData = catalogData;
        this.catalog = catalog;
        this.patrons = patrons;
        this.loans = loans;
        this.libraries = libraries;
        this.notifications = notifications;
    }

    /** A copy held for a patron: "held for Zeynep Arslan until 22.11.2026". */
    public record Hold(Reservation reservation, String patronName) {

        public String describe() {
            return "held for " + patronName + " until " + reservation.holdExpiryDate().format(LoanRules.DATE);
        }
    }

    // ------------------------------------------------------------------ UC-11

    /** FR-36, FR-37: the patron joins the end of the queue of the item. */
    public void reserve(CommandContext ctx, UUID id, UUID mediaItemId, UUID patronId) {
        if (reservations.find(ctx.libraryId(), id).isPresent()) {
            return; // the device sent it twice
        }
        Patron patron = requirePatron(ctx, patronId);
        MediaItem item = catalogData.findItem(ctx.libraryId(), mediaItemId).filter(m -> !m.isDeleted())
                .orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND, "The item does not exist (any more).",
                        "It may have been removed on another device. Check the catalog."));
        boolean available = catalogData.copiesOf(ctx.libraryId(), mediaItemId).stream()
                .anyMatch(c -> c.status() == CopyStatus.AVAILABLE);
        boolean hasLoan = loans.activeOfPatron(ctx.libraryId(), patronId).stream()
                .anyMatch(l -> l.mediaItemId().equals(mediaItemId));
        Optional<Reservation> open = reservations.openOf(ctx.libraryId(), patronId, mediaItemId);
        int position = open.map(r -> positionOf(ctx, r)).orElse(0);

        ReservationRules.checkCanReserve(new ReservationRules.Request(patron.data().name(), patron.status(),
                item.data().title(), available, hasLoan, open.map(Reservation::status).orElse(null), position));

        reservations.insert(new Reservation(id, ctx.libraryId(), mediaItemId, patronId, today(ctx), ctx.now(),
                ReservationStatus.WAITING, null, null, null, ctx.now(), ctx.now(), ctx.nextVersion()));
    }

    /**
     * FR-40, UC-11 3a: the reservation leaves the queue; the following patrons move up (their position is derived).
     * A copy held for a Ready reservation goes to the next patron or becomes Available (Figure 3.13).
     */
    public void cancel(CommandContext ctx, UUID id) {
        Reservation r = reservations.find(ctx.libraryId(), id).orElseThrow(() -> new DomainException(
                ErrorCode.NOT_FOUND, "The reservation does not exist.", "Reload the reservations."));
        if (!ReservationRules.checkCanCancel(r)) {
            return;
        }
        reservations.update(r.closed(ReservationStatus.CANCELLED, today(ctx), ctx.now(), ctx.nextVersion()));
        if (r.status() == ReservationStatus.READY) {
            release(ctx, r.copyId(), "Hold for " + nameOf(ctx, r.patronId()) + " cancelled");
        }
    }

    /** A deactivated patron cannot borrow: their reservations are cancelled, held copies passed on. */
    public void cancelAllOf(CommandContext ctx, UUID patronId) {
        for (Reservation r : reservations.openOfPatron(ctx.libraryId(), patronId)) {
            cancel(ctx, r.id());
        }
    }

    // ------------------------------------------------------------------ the queue and the copies

    /**
     * FR-31, FR-38, UC-8 step 5: a copy of the item has become free. If patrons are waiting, the first one's
     * reservation becomes Ready with the hold expiry date (today plus the hold period) and the copy is to be Held.
     * The caller sets the status of the copy.
     */
    public Optional<Hold> holdForNext(CommandContext ctx, UUID mediaItemId, UUID copyId) {
        List<Reservation> waiting = reservations.waitingFor(ctx.libraryId(), mediaItemId);
        if (waiting.isEmpty()) {
            return Optional.empty();
        }
        Reservation first = waiting.get(0);
        int holdPeriod = libraries.findPolicy(ctx.libraryId()).orElseThrow().holdPeriodDays();
        Reservation ready = first.ready(copyId, ReservationRules.holdExpiry(today(ctx), holdPeriod), ctx.now(),
                ctx.nextVersion());
        reservations.update(ready);
        Hold hold = new Hold(ready, nameOf(ctx, first.patronId()));
        // FR-52, UC-8 step 5: a reservation-ready notification
        notifications.issue(ctx, NotificationRules.ready(ready.id(), catalog.copyLabel(ctx.libraryId(), mediaItemId,
                copyId), hold.patronName(), ready.holdExpiryDate()),
                new Subject(null, ready.id(), mediaItemId, ready.patronId()));
        return Optional.of(hold);
    }

    /** For {@link CatalogControl.HoldFinder}. */
    public Optional<String> holdForNext(CommandContext ctx, Copy copy) {
        return holdForNext(ctx, copy.mediaItemId(), copy.id()).map(Hold::describe);
    }

    /** FR-28: the copy is held for this patron (their reservation is Ready with this copy). */
    public boolean isHeldFor(CommandContext ctx, UUID copyId, UUID patronId) {
        return reservations.readyForCopy(ctx.libraryId(), copyId).map(r -> r.patronId().equals(patronId))
                .orElse(false);
    }

    /** FR-33: a patron is waiting for the item (a Ready reservation already has its copy). */
    public boolean isWaitingFor(CommandContext ctx, UUID mediaItemId) {
        return !reservations.waitingFor(ctx.libraryId(), mediaItemId).isEmpty();
    }

    /**
     * UC-7 step 6: the patron got a copy of the item, so their reservation is Fulfilled (Figure 3.14 "copy lent").
     * If another copy was held for them, it goes to the next patron.
     *
     * @return true if a reservation was fulfilled
     */
    public boolean fulfil(CommandContext ctx, UUID patronId, UUID mediaItemId, UUID lentCopyId) {
        Optional<Reservation> open = reservations.openOf(ctx.libraryId(), patronId, mediaItemId);
        if (open.isEmpty()) {
            return false;
        }
        Reservation r = open.get();
        reservations.update(r.closed(ReservationStatus.FULFILLED, today(ctx), ctx.now(), ctx.nextVersion()));
        if (r.status() == ReservationStatus.READY && r.copyId() != null && !r.copyId().equals(lentCopyId)) {
            release(ctx, r.copyId(), nameOf(ctx, patronId) + " borrowed another copy");
        }
        return true;
    }

    /**
     * FR-39: Ready reservations whose hold expiry date has passed become Expired; the copy goes to the next patron in
     * the queue or becomes Available. Run before the commands and downloads of a library (step 8) and every hour
     * (step 9).
     *
     * @return the number of expired holds
     */
    public int expireHolds(CommandContext ctx) {
        List<Reservation> expired = reservations.holdsExpiredBefore(ctx.libraryId(), today(ctx));
        for (Reservation r : expired) {
            // the hold ends the day after the hold expiry date, whenever the check runs
            LocalDate on = r.holdExpiryDate().plusDays(1);
            reservations.update(r.closed(ReservationStatus.EXPIRED, on, ctx.now(), ctx.nextVersion()));
            String patron = nameOf(ctx, r.patronId());
            Optional<Hold> next = release(ctx, r.copyId(), "Hold for " + patron + " expired on " + on.format(LoanRules.DATE));
            // FR-52: a hold-expired notification
            String title = catalogData.findItem(ctx.libraryId(), r.mediaItemId()).map(m -> m.data().title()).orElse("?");
            notifications.issue(ctx, NotificationRules.holdExpired(r.id(), title, patron, on,
                    next.map(Hold::patronName).orElse(null)), new Subject(null, r.id(), r.mediaItemId(), r.patronId()));
        }
        return expired.size();
    }

    public boolean hasExpiredHolds(UUID libraryId, LocalDate today) {
        return !reservations.holdsExpiredBefore(libraryId, today).isEmpty();
    }

    /** FR-36: number in the queue (1 = next), 0 if not waiting. */
    public int positionOf(CommandContext ctx, Reservation r) {
        List<Reservation> waiting = reservations.waitingFor(ctx.libraryId(), r.mediaItemId());
        for (int i = 0; i < waiting.size(); i++) {
            if (waiting.get(i).id().equals(r.id())) {
                return i + 1;
            }
        }
        return 0;
    }

    // ------------------------------------------------------------------ helpers

    /** A held copy is no longer held for its patron: the next patron gets it, or it is Available (Figure 3.13). */
    private Optional<Hold> release(CommandContext ctx, UUID copyId, String why) {
        if (copyId == null) {
            return Optional.empty();
        }
        Optional<Copy> found = catalogData.findCopy(ctx.libraryId(), copyId).filter(c -> !c.isDeleted());
        if (found.isEmpty() || found.get().status() != CopyStatus.HELD) {
            return Optional.empty();
        }
        Copy copy = found.get();
        Optional<Hold> next = holdForNext(ctx, copy.mediaItemId(), copy.id());
        if (next.isPresent()) {
            catalog.changeStatus(ctx, copy, CopyStatus.HELD, CopyEvent.Kind.HELD, why + "; " + next.get().describe());
        } else {
            catalog.changeStatus(ctx, copy, CopyStatus.AVAILABLE, CopyEvent.Kind.RELEASED, why + "; available again");
        }
        return next;
    }

    private Patron requirePatron(CommandContext ctx, UUID id) {
        return patrons.find(ctx.libraryId(), id).orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND,
                "The patron does not exist.", "Reload the patron list."));
    }

    private String nameOf(CommandContext ctx, UUID patronId) {
        return patrons.find(ctx.libraryId(), patronId).map(p -> p.data().name()).orElse("a patron");
    }

    private static LocalDate today(CommandContext ctx) {
        return LocalDate.ofInstant(ctx.now(), LibraryClock.ZONE);
    }
}
