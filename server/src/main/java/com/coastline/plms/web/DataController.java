package com.coastline.plms.web;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.data.BackupControl;
import com.coastline.plms.application.data.BackupControl.RestoreResult;
import com.coastline.plms.application.data.ExportControl;
import com.coastline.plms.application.data.ImportControl;
import com.coastline.plms.application.data.ImportControl.ImportResult;
import com.coastline.plms.application.library.LibraryClock;
import com.coastline.plms.infrastructure.persistence.BackupRepository.AutoBackup;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** UC-19 Back Up, Import and Export Data (FR-67 – FR-69, FR-77, NFR-7). */
@RestController
@RequestMapping("/api/data")
public class DataController {

    private final BackupControl backups;
    private final ExportControl export;
    private final ImportControl imports;

    public DataController(BackupControl backups, ExportControl export, ImportControl imports) {
        this.backups = backups;
        this.export = export;
        this.imports = imports;
    }

    /** FR-67: the backup file (the device saves it where the librarian chooses). */
    @GetMapping("/backup")
    public ResponseEntity<byte[]> backup(@AuthenticationPrincipal CurrentUser user) {
        return file(backups.backupFile(user.libraryId()), "plms-backup-" + LocalDate.now(LibraryClock.ZONE) + ".json",
                MediaType.APPLICATION_JSON);
    }

    /** FR-68: the content of the backup file chosen by the librarian. */
    @PostMapping(value = "/restore", consumes = MediaType.ALL_VALUE)
    public RestoreResult restore(@AuthenticationPrincipal CurrentUser user, @RequestBody byte[] content) {
        return backups.restore(user, content);
    }

    /** NFR-7: the automatic backups, newest first. */
    @GetMapping("/auto-backups")
    public List<AutoBackup> autoBackups(@AuthenticationPrincipal CurrentUser user) {
        return backups.autoBackups(user);
    }

    @GetMapping("/auto-backups/{id}")
    public ResponseEntity<byte[]> autoBackup(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID id) {
        return file(backups.autoBackupFile(user, id), "plms-auto-backup-" + id.toString().substring(0, 8) + ".json",
                MediaType.APPLICATION_JSON);
    }

    @PostMapping("/auto-backups/{id}/restore")
    public RestoreResult restoreAutoBackup(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID id) {
        return backups.restoreAutoBackup(user, id);
    }

    /** FR-69: catalog.csv, patrons.csv and loans.csv in one ZIP file. */
    @GetMapping("/export")
    public ResponseEntity<byte[]> export(@AuthenticationPrincipal CurrentUser user) {
        return file(export.zip(user.libraryId()), "plms-export-" + LocalDate.now(LibraryClock.ZONE) + ".zip",
                MediaType.parseMediaType("application/zip"));
    }

    /** FR-77: the CSV text of a catalog file. */
    @PostMapping(value = "/import/catalog", consumes = MediaType.ALL_VALUE)
    public ImportResult importCatalog(@AuthenticationPrincipal CurrentUser user, @RequestBody byte[] content) {
        return imports.importCatalog(user, new String(content, StandardCharsets.UTF_8));
    }

    private static ResponseEntity<byte[]> file(byte[] content, String name, MediaType type) {
        return ResponseEntity.ok()
                .contentType(type)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(name).build()
                        .toString())
                .body(content);
    }
}
