package com.coastline.plms.application.sync;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.infrastructure.persistence.SyncRepository;
import com.coastline.plms.infrastructure.persistence.SyncRepository.ProcessedCommand;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * Control object SyncControl of the analysis model: UC-23 Synchronize Library Data (FR-66, FR-78, FR-80).
 * <ul>
 * <li>{@link #push}: applies the commands of a device in the order in which they were made. Each command is one
 * transaction (NFR-5): it is applied completely or not at all.</li>
 * <li>{@link #pull}: returns everything that changed after the version the device already has.</li>
 * </ul>
 */
@Service
public class SyncControl {

    private static final Logger log = LoggerFactory.getLogger(SyncControl.class);
    public static final int MAX_PULL = 1000;

    private final Map<String, CommandHandler> handlers;
    private final List<ChangeSource> sources;
    private final SyncRepository sync;
    private final TransactionTemplate tx;
    private final ApplicationEventPublisher events;
    private final Clock clock;
    private final LibraryClock libraryClock;
    private final List<LibraryCheck> checks;
    private final ObjectMapper json;

    public SyncControl(List<CommandHandler> handlers, List<ChangeSource> sources, SyncRepository sync,
            PlatformTransactionManager txManager, ApplicationEventPublisher events, Clock clock,
            LibraryClock libraryClock, List<LibraryCheck> checks, ObjectMapper json) {
        this.handlers = handlers.stream().collect(Collectors.toMap(CommandHandler::type, Function.identity()));
        this.sources = sources;
        this.sync = sync;
        this.tx = new TransactionTemplate(txManager);
        this.events = events;
        this.clock = clock;
        this.libraryClock = libraryClock;
        this.checks = checks;
        this.json = json;
    }

    public List<CommandResult> push(CurrentUser user, List<SyncCommand> commands) {
        runChecks(user.libraryId());
        List<CommandResult> results = new ArrayList<>();
        for (SyncCommand command : commands) {
            results.add(pushOne(user, command));
        }
        return results;
    }

    private CommandResult pushOne(CurrentUser user, SyncCommand command) {
        try {
            return tx.execute(status -> {
                sync.lockLibrary(user.libraryId());
                Optional<ProcessedCommand> done = sync.findProcessed(command.id());
                if (done.isPresent()) {
                    return previousResult(done.get());
                }
                CommandHandler handler = handlers.get(command.type());
                if (handler == null) {
                    throw new DomainException(ErrorCode.VALIDATION, "Unknown change \"" + command.type() + "\".",
                            "Update the app (reload the page) and try again.");
                }
                Instant now = businessTime(command.createdAt(), libraryClock.now(user.libraryId()));
                CommandContext ctx = new CommandContext(user, now, sync::nextVersion);
                handler.handle(ctx, command.payload());
                if (ctx.lastVersion() > 0) {
                    sync.setLibraryVersion(user.libraryId(), ctx.lastVersion());
                    events.publishEvent(new LibraryChanged(user.libraryId(), ctx.lastVersion()));
                }
                sync.insertProcessed(command.id(), user.libraryId(), user.sessionId(), command.type(), "APPLIED", null,
                        null, null, clock.instant());
                return CommandResult.applied(command.id());
            });
        } catch (ConflictException e) {
            return conflict(user, command, e);
        } catch (DomainException e) {
            return reject(user, command, e.code().name(), e.getMessage(), e.hint());
        } catch (JacksonException | IllegalArgumentException e) {
            log.warn("Command {} ({}) could not be read: {}", command.id(), command.type(), e.getMessage());
            return reject(user, command, ErrorCode.VALIDATION.name(), "The change could not be read.",
                    "Reload the app and enter the change again.");
        }
    }

    /**
     * Changes caused by the passing of time, e.g. expired holds (FR-39), made before the commands and downloads of a
     * library, so that every device sees them (with the developer clock at once). Each check is one transaction with
     * the library locked; a failing check does not stop the synchronisation.
     */
    public void runChecks(UUID libraryId) {
        Instant now = libraryClock.now(libraryId);
        LocalDate today = LocalDate.ofInstant(now, LibraryClock.ZONE);
        for (LibraryCheck check : checks) {
            try {
                if (!check.due(libraryId, today)) {
                    continue;
                }
                tx.executeWithoutResult(status -> {
                    sync.lockLibrary(libraryId);
                    CommandContext ctx = new CommandContext(
                            new CurrentUser(null, libraryId, null, "PLMS", null, null), now, sync::nextVersion);
                    check.run(ctx);
                    if (ctx.lastVersion() > 0) {
                        sync.setLibraryVersion(libraryId, ctx.lastVersion());
                        events.publishEvent(new LibraryChanged(libraryId, ctx.lastVersion()));
                    }
                });
            } catch (RuntimeException e) {
                log.error("Check {} failed for library {}", check.getClass().getSimpleName(), libraryId, e);
            }
        }
    }

    /** How long a device may work offline and still have its changes dated when they were made. */
    static final Duration MAX_OFFLINE = Duration.ofDays(30);

    /**
     * The time at which a change counts as made (loan date, return date, history): the time on the device when the
     * change was made, so that a loan made offline on Monday and sent on Wednesday has Monday as its loan date (FR-27,
     * FR-79). The device time is used only if it is plausible – not later than the time of the library (developer
     * clock included, step 7) and at most {@link #MAX_OFFLINE} earlier; otherwise the time of the library counts.
     */
    static Instant businessTime(Instant onDevice, Instant libraryNow) {
        if (onDevice == null || onDevice.isAfter(libraryNow) || onDevice.isBefore(libraryNow.minus(MAX_OFFLINE))) {
            return libraryNow;
        }
        return onDevice;
    }

    /** Records the rejection, so that the same command sent again gets the same answer. */
    private CommandResult reject(CurrentUser user, SyncCommand command, String code, String message, String hint) {
        tx.executeWithoutResult(status -> sync.insertProcessed(command.id(), user.libraryId(), user.sessionId(),
                command.type(), "REJECTED", code, message, hint, clock.instant()));
        return CommandResult.rejected(command.id(), code, message, hint);
    }

    /** FR-81: not applied; both versions go back to the device (and are kept for a command sent again). */
    private CommandResult conflict(CurrentUser user, SyncCommand command, ConflictException e) {
        String details = json.writeValueAsString(e.details());
        tx.executeWithoutResult(status -> sync.insertProcessed(command.id(), user.libraryId(), user.sessionId(),
                command.type(), "CONFLICT", e.code().name(), e.getMessage(), e.hint(), details, clock.instant()));
        return CommandResult.conflict(command.id(), e.getMessage(), e.hint(), e.details());
    }

    private CommandResult previousResult(ProcessedCommand p) {
        return switch (p.status()) {
            case "APPLIED" -> CommandResult.applied(p.commandId());
            case "CONFLICT" -> CommandResult.conflict(p.commandId(), p.errorText(), p.errorHint(),
                    p.details() == null ? Map.of() : json.readValue(p.details(), new TypeReference<Map<String, Object>>() {
                    }));
            default -> CommandResult.rejected(p.commandId(), p.errorCode(), p.errorText(), p.errorHint());
        };
    }

    /**
     * {@code epoch}: grows when the data of the library is replaced by a restore (FR-68); a device that has another
     * epoch removes its local copy and downloads everything again.
     */
    public record PullResult(List<EntityChange> changes, long latestVersion, boolean hasMore, int epoch) {
    }

    /**
     * A change of the library that is not a command of a device (restore, import): one transaction with the library
     * locked (NFR-5); the devices are told about it like about a command.
     */
    public <T> T change(UUID libraryId, CurrentUser user, java.util.function.Function<CommandContext, T> work) {
        Instant now = libraryClock.now(libraryId);
        return tx.execute(status -> {
            sync.lockLibrary(libraryId);
            CommandContext ctx = new CommandContext(user, now, sync::nextVersion);
            T result = work.apply(ctx);
            if (ctx.lastVersion() > 0) {
                sync.setLibraryVersion(libraryId, ctx.lastVersion());
                events.publishEvent(new LibraryChanged(libraryId, ctx.lastVersion()));
            }
            return result;
        });
    }

    /**
     * UC-23 step 2: everything that changed after {@code since}, oldest first.
     * <p>
     * The library version is read first: every change up to it is committed (changes are made under the library
     * lock), so the device can safely continue from it. Changes committed while this method runs have a higher
     * version and are left for the next pull.
     */
    public PullResult pull(CurrentUser user, long since, int limit) {
        runChecks(user.libraryId());
        int max = Math.max(1, Math.min(limit, MAX_PULL));
        return tx.execute(status -> {
            long upTo = sync.libraryVersion(user.libraryId());
            List<EntityChange> all = new ArrayList<>();
            long cutoff = upTo;
            for (ChangeSource source : sources) {
                List<EntityChange> part = source.changesSince(user.libraryId(), since, upTo, max);
                all.addAll(part);
                if (part.size() >= max) {
                    // this source may have more rows after its last one: nothing newer may be sent yet
                    cutoff = Math.min(cutoff, part.get(part.size() - 1).version());
                }
            }
            long limitVersion = cutoff;
            List<EntityChange> page = all.stream()
                    .filter(c -> c.version() <= limitVersion)
                    .sorted(Comparator.comparingLong(EntityChange::version))
                    .limit(max)
                    .toList();
            boolean hasMore = cutoff < upTo || all.size() > page.size();
            long latest = hasMore ? page.get(page.size() - 1).version() : upTo;
            sync.markSessionSynced(user.sessionId(), clock.instant());
            return new PullResult(page, Math.max(latest, since), hasMore, sync.libraryEpoch(user.libraryId()));
        });
    }
}
