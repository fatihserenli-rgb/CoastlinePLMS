package com.coastline.plms.web.sync;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.sync.CommandResult;
import com.coastline.plms.application.sync.SyncCommand;
import com.coastline.plms.application.sync.SyncControl;
import com.coastline.plms.application.sync.SyncControl.PullResult;
import com.coastline.plms.infrastructure.persistence.SyncRepository;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.async.DeferredResult;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** REST interface of UC-23 Synchronize Library Data. */
@RestController
@RequestMapping("/api/sync")
public class SyncController {

    private final SyncControl sync;
    private final SyncRepository versions;
    private final LiveUpdateHub hub;

    public SyncController(SyncControl sync, SyncRepository versions, LiveUpdateHub hub) {
        this.sync = sync;
        this.versions = versions;
        this.hub = hub;
    }

    public record PushRequest(@NotNull @Size(max = 500) List<SyncCommand> commands) {
    }

    public record PushResponse(List<CommandResult> results) {
    }

    /** UC-23 steps 2 and 4: the device sends its changes in the order in which they were made. */
    @PostMapping("/push")
    public PushResponse push(@AuthenticationPrincipal CurrentUser user, @Valid @RequestBody PushRequest request) {
        return new PushResponse(sync.push(user, request.commands()));
    }

    /** The device asks for everything that changed after the version it has. */
    @GetMapping("/pull")
    public PullResult pull(@AuthenticationPrincipal CurrentUser user,
            @RequestParam(defaultValue = "0") long since,
            @RequestParam(defaultValue = "500") int limit) {
        return sync.pull(user, since, limit);
    }

    /** Live updates: an event "changed" whenever the library has a new version. */
    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@AuthenticationPrincipal CurrentUser user, HttpServletResponse response) {
        // tell proxies not to buffer the stream
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader("X-Accel-Buffering", "no");
        return hub.open(user.libraryId(), versions.libraryVersion(user.libraryId()));
    }

    /**
     * Live updates for networks that hold back streams: answers {"version": n} as soon as the library has a
     * version newer than {@code since}, or after at most 25 seconds.
     */
    @GetMapping("/wait")
    public DeferredResult<Map<String, Long>> waitForChange(@AuthenticationPrincipal CurrentUser user,
            @RequestParam(defaultValue = "0") long since) {
        return hub.waitForChange(user.libraryId(), since, () -> versions.libraryVersion(user.libraryId()),
                Duration.ofSeconds(25));
    }
}
