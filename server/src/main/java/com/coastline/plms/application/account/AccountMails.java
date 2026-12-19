package com.coastline.plms.application.account;

import com.coastline.plms.application.mail.MailGateway;
import com.coastline.plms.application.mail.MailGateway.MailMessage;
import com.coastline.plms.domain.account.UserAccount;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

/** Texts of the account e-mails (verification, password reset). */
@Component
public class AccountMails {

    private final MailGateway mail;

    public AccountMails(MailGateway mail) {
        this.mail = mail;
    }

    public void sendVerification(UserAccount user, String linkBase, String token) {
        String link = linkBase + "/verify-email?token=" + token;
        send(user, "Confirm your PLMS account",
                "Welcome to PLMS! Please confirm your e-mail address to finish the registration.",
                "Confirm e-mail address", link, "The link is valid for 24 hours.");
    }

    public void sendPasswordReset(UserAccount user, String linkBase, String token) {
        String link = linkBase + "/reset-password?token=" + token;
        send(user, "Reset your PLMS password",
                "Somebody asked to reset the password of your PLMS account. If this was you, choose a new password.",
                "Choose a new password", link,
                "The link can be used once and is valid for 30 minutes. If you did not ask for it, ignore this e-mail.");
    }

    /** FR-8: the invitation of a patron to the self-service of the library. */
    public void sendInvitation(UserAccount user, String libraryName, String linkBase, String token) {
        String link = linkBase + "/accept-invitation?token=" + token;
        send(user, "Your account at " + libraryName,
                HtmlUtils.htmlEscape(libraryName) + " invites you to PLMS. There you can see your loans, reservations and "
                        + "fines, renew loans and reserve items – from your computer or phone.",
                "Choose your password", link, "The link is valid for 7 days. Your login is this e-mail address.");
    }

    private void send(UserAccount user, String subject, String intro, String action, String link, String note) {
        String text = "Hello " + user.name() + ",\n\n" + intro + "\n\n" + action + ": " + link + "\n\n" + note
                + "\n\nPLMS – Personal Library Management System";
        String html = """
                <div style="font-family:Arial,sans-serif;max-width:520px">
                  <p>Hello %s,</p>
                  <p>%s</p>
                  <p><a href="%s" style="display:inline-block;padding:10px 18px;background:#1e3a5f;color:#fff;
                     border-radius:6px;text-decoration:none">%s</a></p>
                  <p style="color:#666;font-size:13px">%s<br>If the button does not work, open this address:<br>%s</p>
                  <p style="color:#666;font-size:13px">PLMS – Personal Library Management System</p>
                </div>
                """.formatted(HtmlUtils.htmlEscape(user.name()), intro, link, action, note, link);
        mail.send(new MailMessage(user.email(), subject, text, html));
    }
}
