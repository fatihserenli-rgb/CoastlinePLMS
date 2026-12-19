package com.coastline.plms.application.notification;

/**
 * Boundary object to the push services of the browsers (Web Push, FR-53): delivers a notification of the device to
 * one subscribed browser. The implementation encrypts the message (RFC 8291) and signs the request (VAPID, RFC 8292);
 * tests replace it with a recording fake.
 */
public interface PushGateway {

    /** What a browser gives when it allows notifications: where to send them and its keys (base64url). */
    record PushSubscription(String endpoint, String p256dh, String auth) {
    }

    /** What the device shows; {@code url} opens when the notification is clicked. */
    record PushMessage(String title, String body, String url, String tag) {
    }

    enum Result {
        SENT,
        /** the subscription does not exist any more (the browser withdrew the permission): forget it */
        GONE,
        FAILED
    }

    record Outcome(Result result, String error) {
    }

    Outcome send(PushSubscription subscription, PushMessage message);

    /** The public VAPID key the browsers need to subscribe (base64url, uncompressed P-256 point). */
    String publicKey();
}
