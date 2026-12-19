package com.coastline.plms.application.mail;

/**
 * Boundary object MailGateway of the analysis model: sends e-mails through the mail server (NFR-23).
 * The implementation is in the infrastructure layer; tests replace it with a recording fake.
 */
public interface MailGateway {

    void send(MailMessage message);

    record MailMessage(String to, String subject, String text, String html) {
    }
}
