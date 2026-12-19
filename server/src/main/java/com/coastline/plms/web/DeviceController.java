package com.coastline.plms.web;

import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.account.DeviceControl;
import com.coastline.plms.application.account.DeviceControl.DeviceView;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** UC-24 Manage Devices (FR-82): the device list and signing a device out. */
@RestController
@RequestMapping("/api/devices")
public class DeviceController {

    private final DeviceControl devices;

    public DeviceController(DeviceControl devices) {
        this.devices = devices;
    }

    @GetMapping
    public List<DeviceView> list(@AuthenticationPrincipal CurrentUser user) {
        return devices.devices(user);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void signOut(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID id) {
        devices.signOut(user, id);
    }
}
