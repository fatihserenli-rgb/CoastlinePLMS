package com.coastline.plms.application.account;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.infrastructure.persistence.PushSubscriptionRepository;
import com.coastline.plms.infrastructure.persistence.UserSessionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * UC-24 Manage Devices (FR-82): the devices on which the account is logged in, with platform and the time of the last
 * synchronisation; signing a device out. The signed-out device removes its local copy of the library as soon as it
 * reaches the server again (UC-24 step 4, FR-72).
 */
@Service
public class DeviceControl {

    private final UserSessionRepository sessions;
    private final PushSubscriptionRepository subscriptions;
    private final Clock clock;

    public DeviceControl(UserSessionRepository sessions, PushSubscriptionRepository subscriptions, Clock clock) {
        this.sessions = sessions;
        this.subscriptions = subscriptions;
        this.clock = clock;
    }

    /** One entry of the device list (class Device: name, platform, lastSyncedOn). */
    public record DeviceView(UUID id, String name, String platform, Instant signedInAt, Instant lastSeenAt,
            Instant lastSyncedAt, boolean current) {
    }

    @Transactional(readOnly = true)
    public List<DeviceView> devices(CurrentUser user) {
        return sessions.activeDevices(user.userId(), clock.instant()).stream()
                .map(d -> new DeviceView(d.id(), d.deviceName(), d.platform(), d.createdAt(), d.lastSeenAt(),
                        d.lastSyncedAt(), d.id().equals(user.sessionId())))
                .toList();
    }

    /**
     * UC-24 steps 3–4: ends the session of the device; it no longer gets notifications. The current device is logged
     * out on the device itself instead (3a, FR-72).
     */
    @Transactional
    public void signOut(CurrentUser user, UUID deviceId) {
        if (!sessions.revokeRemotely(deviceId, user.userId(), clock.instant())) {
            throw new DomainException(ErrorCode.NOT_FOUND, "The device is not signed in (any more).",
                    "Reload the device list.");
        }
        subscriptions.deleteOfSession(deviceId);
    }
}
