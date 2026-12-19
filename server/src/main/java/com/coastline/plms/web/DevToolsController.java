package com.coastline.plms.web;

import java.time.LocalDate;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.data.BackupControl;
import com.coastline.plms.application.library.DevClockControl;
import com.coastline.plms.application.library.DevClockControl.ClockState;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Developer tools (step 7): the developer clock of the library of the user. Only works when the server runs with
 * {@code plms.dev-tools=true} ({@code pnpm dev}); GET then tells the devices whether to show the tools.
 */
@RestController
@RequestMapping("/api/dev")
public class DevToolsController {

    private final DevClockControl clock;
    private final BackupControl backups;

    public DevToolsController(DevClockControl clock, BackupControl backups) {
        this.clock = clock;
        this.backups = backups;
    }

    /** NFR-7 at once: an automatic backup now, without waiting for the daily one (step 14). */
    @PostMapping("/auto-backup")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void autoBackup(@AuthenticationPrincipal CurrentUser user) {
        if (!clock.enabled()) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, "The developer tools are turned off on this server.",
                    "Start the server with PLMS_DEV_TOOLS=true (pnpm dev does).");
        }
        backups.makeAutoBackup(user.libraryId(), "DAILY");
    }

    @GetMapping("/clock")
    public ClockState clock(@AuthenticationPrincipal CurrentUser user) {
        return clock.state(user.libraryId());
    }

    /** One of: {@code days} (move by), {@code date} (set to) or {@code reset: true} (back to the real time). */
    public record ClockChange(Long days, LocalDate date, Boolean reset) {
    }

    @PostMapping("/clock")
    public ClockState change(@AuthenticationPrincipal CurrentUser user, @RequestBody ClockChange change) {
        if (Boolean.TRUE.equals(change.reset())) {
            return clock.reset(user.libraryId());
        }
        if (change.date() != null) {
            return clock.setDate(user.libraryId(), change.date());
        }
        if (change.days() != null) {
            return clock.moveBy(user.libraryId(), change.days());
        }
        throw new DomainException(ErrorCode.VALIDATION, "Say how to change the clock.",
                "Send \"days\", \"date\" or \"reset\".");
    }
}
