package com.coastline.plms.infrastructure.system;

import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Checks that the PostgreSQL database can be reached and reports its version
 * and the latest applied Flyway migration.
 */
@Component
public class DatabaseStatusProbe {

    private final JdbcTemplate jdbc;

    public DatabaseStatusProbe(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public DatabaseStatus probe() {
        try {
            String version = jdbc.queryForObject("SHOW server_version", String.class);
            String schema = jdbc.queryForObject(
                    "SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank DESC LIMIT 1",
                    String.class);
            return new DatabaseStatus(true, version, schema);
        } catch (DataAccessException e) {
            return new DatabaseStatus(false, null, null);
        }
    }

    public record DatabaseStatus(boolean up, String version, String schemaVersion) {
    }
}
