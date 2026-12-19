package com.coastline.plms.web;

import java.time.Instant;

import com.coastline.plms.infrastructure.system.DatabaseStatusProbe;
import com.coastline.plms.infrastructure.system.DatabaseStatusProbe.DatabaseStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * System status used by the client to show whether the server and the cloud database are reachable.
 */
@RestController
@RequestMapping("/api/system")
public class SystemController {

    private final DatabaseStatusProbe databaseProbe;
    private final String version;

    public SystemController(DatabaseStatusProbe databaseProbe, @Value("${plms.version}") String version) {
        this.databaseProbe = databaseProbe;
        this.version = version;
    }

    @GetMapping("/health")
    public ResponseEntity<HealthResponse> health() {
        DatabaseStatus db = databaseProbe.probe();
        HealthResponse body = new HealthResponse(
                db.up() ? "UP" : "DEGRADED",
                version,
                Instant.now(),
                new DatabaseInfo(db.up() ? "UP" : "DOWN", db.version(), db.schemaVersion()));
        return db.up() ? ResponseEntity.ok(body) : ResponseEntity.status(503).body(body);
    }

    public record HealthResponse(String status, String version, Instant serverTime, DatabaseInfo database) {
    }

    public record DatabaseInfo(String status, String version, String schemaVersion) {
    }
}
