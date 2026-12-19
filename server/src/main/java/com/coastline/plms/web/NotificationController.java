package com.coastline.plms.web;

import java.util.Map;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.notification.NotificationControl;
import com.coastline.plms.application.notification.NotificationControl.Settings;
import com.coastline.plms.application.notification.PushGateway.PushSubscription;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Notification settings of the library and of this device (FR-53, FR-54), and the checks of UC-16 on request. */
@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationControl notifications;

    public NotificationController(NotificationControl notifications) {
        this.notifications = notifications;
    }

    @GetMapping("/settings")
    public Settings settings(@AuthenticationPrincipal CurrentUser user) {
        return notifications.settings(user);
    }

    /** Only the given settings change. */
    public record SettingsChange(Boolean emailReminders, Boolean readingReminders) {
    }

    @PutMapping("/settings")
    public Settings change(@AuthenticationPrincipal CurrentUser user, @RequestBody SettingsChange change) {
        if (change.emailReminders() != null) {
            notifications.setEmailReminders(user, change.emailReminders());
        }
        if (change.readingReminders() != null) {
            notifications.setReadingReminders(user, change.readingReminders());
        }
        return notifications.settings(user);
    }

    /** The subscription as the browser gives it (PushSubscription.toJSON()). */
    public record BrowserSubscription(String endpoint, Map<String, String> keys) {

        PushSubscription toPush() {
            return new PushSubscription(endpoint, keys == null ? null : keys.get("p256dh"),
                    keys == null ? null : keys.get("auth"));
        }
    }

    @PostMapping("/push-subscription")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void subscribe(@AuthenticationPrincipal CurrentUser user, @RequestBody BrowserSubscription s) {
        notifications.subscribe(user, s.toPush());
    }

    public record Endpoint(String endpoint) {
    }

    @DeleteMapping("/push-subscription")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unsubscribe(@AuthenticationPrincipal CurrentUser user, @RequestBody Endpoint e) {
        notifications.unsubscribe(user, e.endpoint());
    }

    @PostMapping("/push-test")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void test(@AuthenticationPrincipal CurrentUser user) {
        notifications.sendTest(user);
    }

    public record CheckResult(long issued) {
    }

    @PostMapping("/check")
    public CheckResult check(@AuthenticationPrincipal CurrentUser user) {
        return new CheckResult(notifications.runChecksNow(user));
    }
}
