package com.coastline.plms.web.sync;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.function.LongSupplier;

import com.coastline.plms.application.sync.LibraryChanged;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.context.request.async.DeferredResult;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Tells the online devices of a library when its data has changed, so that they fetch the change at once
 * (FR-78: visible within 10 seconds). It observes {@link LibraryChanged} events after the change has been
 * committed. Two ways are offered:
 * <ul>
 * <li>an open stream (Server-Sent Events) – the normal way;</li>
 * <li>"long polling" ({@link #waitForChange}) – for networks whose proxies hold back streams (e.g. the
 * Cloudflare quick tunnel used for phone tests): the request is answered as soon as the library changes.</li>
 * </ul>
 */
@Component
public class LiveUpdateHub {

    /** The browser reconnects by itself when the stream ends. */
    private static final Duration STREAM_LIFETIME = Duration.ofMinutes(15);

    private final Map<UUID, Set<SseEmitter>> streams = new ConcurrentHashMap<>();
    private final Map<UUID, Set<DeferredResult<Map<String, Long>>>> waiters = new ConcurrentHashMap<>();

    public SseEmitter open(UUID libraryId, long currentVersion) {
        SseEmitter emitter = new SseEmitter(STREAM_LIFETIME.toMillis());
        Set<SseEmitter> set = streams.computeIfAbsent(libraryId, k -> new CopyOnWriteArraySet<>());
        set.add(emitter);
        Runnable remove = () -> set.remove(emitter);
        emitter.onCompletion(remove);
        emitter.onTimeout(remove);
        emitter.onError(e -> remove.run());
        send(set, emitter, "changed", "{\"version\":" + currentVersion + "}");
        return emitter;
    }

    /**
     * Answers when the library has a version newer than {@code since}, at the latest after {@code timeout} with the
     * current version.
     */
    public DeferredResult<Map<String, Long>> waitForChange(UUID libraryId, long since, LongSupplier version,
            Duration timeout) {
        DeferredResult<Map<String, Long>> result = new DeferredResult<>(timeout.toMillis(),
                () -> Map.of("version", version.getAsLong()));
        Set<DeferredResult<Map<String, Long>>> set = waiters.computeIfAbsent(libraryId,
                k -> new CopyOnWriteArraySet<>());
        set.add(result);
        result.onCompletion(() -> set.remove(result));
        // checked after registering, so that a change committed in between is not missed
        long current = version.getAsLong();
        if (current > since) {
            result.setResult(Map.of("version", current));
        }
        return result;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onLibraryChanged(LibraryChanged event) {
        Set<SseEmitter> set = streams.get(event.libraryId());
        if (set != null) {
            for (SseEmitter emitter : set) {
                send(set, emitter, "changed", "{\"version\":" + event.version() + "}");
            }
        }
        Set<DeferredResult<Map<String, Long>>> waiting = waiters.get(event.libraryId());
        if (waiting != null) {
            for (DeferredResult<Map<String, Long>> w : waiting) {
                w.setResult(Map.of("version", event.version()));
            }
        }
    }

    /** Keeps idle connections open through proxies and tunnels. */
    @Scheduled(fixedRate = 20_000)
    public void heartbeat() {
        streams.forEach((lib, set) -> set.forEach(emitter -> {
            try {
                emitter.send(SseEmitter.event().comment("ping"));
            } catch (IOException | IllegalStateException e) {
                set.remove(emitter);
            }
        }));
    }

    public int openStreams() {
        return streams.values().stream().mapToInt(Set::size).sum();
    }

    private static void send(Set<SseEmitter> set, SseEmitter emitter, String name, String data) {
        try {
            emitter.send(SseEmitter.event().name(name).data(data, MediaType.APPLICATION_JSON));
        } catch (IOException | IllegalStateException e) {
            set.remove(emitter);
        }
    }
}
