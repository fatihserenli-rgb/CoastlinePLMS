package com.coastline.plms.application.notification;

import java.util.Optional;

import com.coastline.plms.application.mail.MailGateway;
import com.coastline.plms.application.mail.MailGateway.MailMessage;
import com.coastline.plms.domain.catalog.MediaItem;
import com.coastline.plms.domain.loan.Loan;
import com.coastline.plms.domain.loan.LoanRules;
import com.coastline.plms.domain.notification.Notification;
import com.coastline.plms.domain.notification.NotificationType;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.reservation.Reservation;
import com.coastline.plms.infrastructure.persistence.CatalogRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.LoanRepository;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import com.coastline.plms.infrastructure.persistence.ReservationRepository;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

/**
 * FR-54, UC-16 step 5: where e-mail reminders are turned on, due-soon, overdue and reservation-ready reminders are
 * e-mailed to the patron concerned. The result is kept with the notification; if the mail server cannot be reached,
 * the notification is still shown and the failure is recorded (UC-16 5a).
 */
@Component
public class MailReminderObserver implements NotificationObserver {

    public static final String SENT = "SENT";
    public static final String FAILED = "FAILED";
    public static final String NO_ADDRESS = "NO_ADDRESS";

    private final LibraryRepository libraries;
    private final PatronRepository patrons;
    private final LoanRepository loans;
    private final ReservationRepository reservations;
    private final CatalogRepository catalog;
    private final MailGateway mail;
    private final ObjectProvider<NotificationCenter> center;

    public MailReminderObserver(LibraryRepository libraries, PatronRepository patrons, LoanRepository loans,
            ReservationRepository reservations, CatalogRepository catalog, MailGateway mail,
            ObjectProvider<NotificationCenter> center) {
        this.libraries = libraries;
        this.patrons = patrons;
        this.loans = loans;
        this.reservations = reservations;
        this.catalog = catalog;
        this.mail = mail;
        this.center = center;
    }

    @Override
    public void notificationIssued(Notification n) {
        if (!n.type().emailsPatron() || n.patronId() == null || !libraries.emailReminders(n.libraryId())) {
            return;
        }
        Optional<Patron> patron = patrons.find(n.libraryId(), n.patronId());
        if (patron.isEmpty()) {
            return;
        }
        String to = patron.get().data().email();
        if (to == null) {
            center.getObject().recordEmail(n, NO_ADDRESS, null, null);
            return;
        }
        Optional<MailMessage> message = compose(n, patron.get(), to);
        if (message.isEmpty()) {
            return;
        }
        try {
            mail.send(message.get());
            center.getObject().recordEmail(n, SENT, to, null);
        } catch (RuntimeException e) {
            center.getObject().recordEmail(n, FAILED, to, e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
        }
    }

    private Optional<MailMessage> compose(Notification n, Patron patron, String to) {
        String library = libraries.findById(n.libraryId()).map(l -> l.name()).orElse("the library");
        String subject;
        String text;
        if (n.type() == NotificationType.RESERVATION_READY) {
            Optional<Reservation> r = reservations.find(n.libraryId(), n.reservationId());
            if (r.isEmpty() || r.get().holdExpiryDate() == null) {
                return Optional.empty();
            }
            String title = title(n, r.get().mediaItemId());
            subject = "“" + title + "” is ready for you";
            text = "the item you reserved, “" + title + "”, is now waiting for you at " + library + ". It is kept for"
                    + " you until " + r.get().holdExpiryDate().format(LoanRules.DATE) + ".";
        } else {
            Optional<Loan> loan = loans.find(n.libraryId(), n.loanId());
            if (loan.isEmpty()) {
                return Optional.empty();
            }
            String title = title(n, loan.get().mediaItemId());
            String due = loan.get().dueDate().format(LoanRules.DATE);
            if (n.type() == NotificationType.DUE_SOON) {
                subject = "Reminder: “" + title + "” is due on " + due;
                text = "this is a reminder that “" + title + "”, which you borrowed from " + library + ", is due on "
                        + due + ".";
            } else {
                subject = "“" + title + "” is overdue";
                text = "“" + title + "”, which you borrowed from " + library + ", was due on " + due
                        + ". Please return it as soon as possible; late fines may apply.";
            }
        }
        String plain = "Hello " + patron.data().name() + ",\n\n" + text + "\n\n" + library + " (PLMS)";
        String html = """
                <div style="font-family:Arial,sans-serif;max-width:520px">
                  <p>Hello %s,</p>
                  <p>%s</p>
                  <p style="color:#666;font-size:13px">%s (PLMS – Personal Library Management System)</p>
                </div>
                """.formatted(HtmlUtils.htmlEscape(patron.data().name()), HtmlUtils.htmlEscape(text),
                HtmlUtils.htmlEscape(library));
        return Optional.of(new MailMessage(to, subject, plain, html));
    }

    private String title(Notification n, java.util.UUID mediaItemId) {
        return catalog.findItem(n.libraryId(), mediaItemId).map(MediaItem::data).map(d -> d.title()).orElse("your item");
    }
}
