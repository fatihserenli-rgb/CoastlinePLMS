package com.coastline.plms.application.data;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.sync.ChangeSource;
import com.coastline.plms.application.sync.SyncControl;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.infrastructure.persistence.BackupRepository;
import com.coastline.plms.infrastructure.persistence.BackupRepository.AutoBackup;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.SyncRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Control object BackupControl of the analysis model (UC-19 steps 2 and 3, FR-67, FR-68, NFR-5, NFR-7): writes all data
 * of a library to a backup file, replaces the data with the data of a backup file – completely or not at all – and
 * keeps the automatic daily backups.
 * <p>
 * A backup file is JSON: {"format": "plms-backup", "formatVersion": 1, "createdAt", "libraryName", "counts",
 * "checksum" (SHA-256 of the data), "data"}.
 */
@Service
public class BackupControl {

    private static final Logger log = LoggerFactory.getLogger(BackupControl.class);
    public static final String FORMAT = "plms-backup";
    public static final int FORMAT_VERSION = 1;
    /** NFR-7 */
    public static final int KEEP = 7;
    public static final Duration DAILY = Duration.ofDays(1);

    private final BackupRepository backups;
    private final SyncControl sync;
    private final SyncRepository syncRows;
    private final LibraryRepository libraries;
    private final List<ChangeSource> sources;
    private final ObjectMapper json;
    private final Clock clock;
    private final TransactionTemplate tx;

    public BackupControl(BackupRepository backups, SyncControl sync, SyncRepository syncRows,
            LibraryRepository libraries, List<ChangeSource> sources, ObjectMapper json, Clock clock,
            PlatformTransactionManager txManager) {
        this.backups = backups;
        this.sync = sync;
        this.syncRows = syncRows;
        this.libraries = libraries;
        this.sources = sources;
        this.json = json;
        this.clock = clock;
        this.tx = new TransactionTemplate(txManager);
    }

    // ------------------------------------------------------------------ FR-67

    /** UC-19 step 2: the backup file with all data of the library (a consistent state: the library is locked). */
    public byte[] backupFile(UUID libraryId) {
        return tx.execute(status -> {
            syncRows.lockLibrary(libraryId);
            return file(libraryId);
        });
    }

    private byte[] file(UUID libraryId) {
        ObjectNode data = backups.dump(libraryId);
        ObjectNode doc = json.createObjectNode();
        doc.put("format", FORMAT);
        doc.put("formatVersion", FORMAT_VERSION);
        doc.put("createdAt", clock.instant().toString());
        doc.put("libraryName", data.path("library").path("name").asString());
        ObjectNode counts = doc.putObject("counts");
        data.properties().forEach(e -> {
            if (e.getValue().isArray()) {
                counts.put(e.getKey(), e.getValue().size());
            }
        });
        doc.put("checksum", checksum(data));
        doc.set("data", data);
        return json.writeValueAsBytes(doc);
    }

    // ------------------------------------------------------------------ FR-68

    /** What a restore did. */
    public record RestoreResult(String backupCreatedAt, Map<String, Integer> counts) {
    }

    /**
     * UC-19 step 3: replaces the data of the library with the data of the backup file. The file is checked first (3a);
     * the replacement is one transaction (NFR-5): if anything fails, the current data stays. The current data is kept
     * as an automatic backup first, so that a mistaken restore can be undone. The devices download the library again.
     */
    public RestoreResult restore(CurrentUser user, byte[] content) {
        JsonNode doc;
        try {
            doc = json.readTree(content);
        } catch (JacksonException e) {
            throw notABackup();
        }
        if (doc == null || !doc.isObject() || !FORMAT.equals(doc.path("format").asString(""))) {
            throw notABackup();
        }
        if (doc.path("formatVersion").asInt(0) > FORMAT_VERSION) {
            throw new DomainException(ErrorCode.VALIDATION, "The backup was made by a newer version of PLMS.",
                    "Update PLMS (reload the page) and try again.");
        }
        JsonNode data = doc.path("data");
        if (!data.isObject() || !checksum(data).equals(doc.path("checksum").asString(""))) {
            throw damaged("The backup file is damaged.");
        }
        UUID libraryId = user.libraryId();
        try {
            Map<String, Integer> counts = sync.change(libraryId, user, ctx -> {
                saveAutoBackup(libraryId, "BEFORE_RESTORE", file(libraryId));
                Map<String, Integer> c = backups.replace(libraryId, data, ctx.now(), ctx::nextVersion);
                // every restored row must be readable by PLMS (e.g. no unknown status), otherwise nothing is changed
                for (ChangeSource s : sources) {
                    s.changesSince(libraryId, 0, Long.MAX_VALUE, Integer.MAX_VALUE);
                }
                syncRows.nextEpoch(libraryId);
                ctx.nextVersion(); // the devices are told even if the backup was empty
                return c;
            });
            log.info("Library {} restored from a backup of {}", libraryId, doc.path("createdAt").asString(""));
            return new RestoreResult(doc.path("createdAt").asString(null), counts);
        } catch (DuplicateKeyException e) {
            throw new DomainException(ErrorCode.VALIDATION, "The backup contains records of another library.",
                    "A backup can be restored into the library it was made from, or into a new account after the old "
                            + "account was deleted. Your current data was not changed.");
        } catch (DomainException e) {
            throw e;
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException | NullPointerException e) {
            log.warn("Restore of library {} failed: {}", libraryId, e.getMessage());
            throw damaged("The backup file is damaged: its data could not be restored.");
        }
    }

    private static DomainException notABackup() {
        return new DomainException(ErrorCode.VALIDATION, "The file is not a PLMS backup.",
                "Choose a file that PLMS saved with “Back up” (plms-backup-….json). Your current data was not changed.");
    }

    private static DomainException damaged(String message) {
        return new DomainException(ErrorCode.VALIDATION, message,
                "Choose another backup, e.g. one of the automatic backups. Your current data was not changed.");
    }

    private String checksum(JsonNode data) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256")
                    .digest(json.writeValueAsString(data).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    // ------------------------------------------------------------------ NFR-7

    /** NFR-7: a daily backup of every library whose last one is a day old (called every hour). */
    public int dailyBackups() {
        int made = 0;
        Instant now = clock.instant();
        for (UUID libraryId : libraries.allIds()) {
            Instant last = backups.lastDailyBackup(libraryId);
            if (last == null || !last.plus(DAILY).isAfter(now)) {
                try {
                    makeAutoBackup(libraryId, "DAILY");
                    made++;
                } catch (RuntimeException e) {
                    log.error("Automatic backup of library {} failed", libraryId, e);
                }
            }
        }
        return made;
    }

    /** An automatic backup at once (the developer tools; the daily job). */
    public void makeAutoBackup(UUID libraryId, String reason) {
        tx.executeWithoutResult(status -> {
            syncRows.lockLibrary(libraryId);
            saveAutoBackup(libraryId, reason, file(libraryId));
        });
    }

    private void saveAutoBackup(UUID libraryId, String reason, byte[] file) {
        backups.insertAuto(UUID.randomUUID(), libraryId, clock.instant(), reason, gzip(file));
        backups.keepNewest(libraryId, KEEP);
    }

    public List<AutoBackup> autoBackups(CurrentUser user) {
        return backups.autoBackups(user.libraryId());
    }

    /** The automatic backup as a backup file (it can be saved and restored like one). */
    public byte[] autoBackupFile(CurrentUser user, UUID id) {
        return gunzip(backups.autoBackupContent(user.libraryId(), id)
                .orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND, "The automatic backup does not exist (any "
                        + "more).", "Reload the list; only the seven newest backups are kept.")));
    }

    public RestoreResult restoreAutoBackup(CurrentUser user, UUID id) {
        return restore(user, autoBackupFile(user, id));
    }

    private static byte[] gzip(byte[] data) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (GZIPOutputStream z = new GZIPOutputStream(out)) {
            z.write(data);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }

    private static byte[] gunzip(byte[] data) {
        try (GZIPInputStream z = new GZIPInputStream(new ByteArrayInputStream(data))) {
            return z.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
