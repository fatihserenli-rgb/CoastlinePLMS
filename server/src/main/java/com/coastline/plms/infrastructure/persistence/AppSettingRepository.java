package com.coastline.plms.infrastructure.persistence;

import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Settings of the server itself (table app_setting), e.g. the VAPID key pair of Web Push. */
@Repository
public class AppSettingRepository {

    private final JdbcClient jdbc;

    public AppSettingRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<String> get(String name) {
        return jdbc.sql("SELECT value FROM app_setting WHERE name = :name").param("name", name).query(String.class)
                .optional();
    }

    /** Stores the value unless another server process was quicker; returns the value that is stored. */
    public String putIfAbsent(String name, String value) {
        jdbc.sql("INSERT INTO app_setting (name, value) VALUES (:name, :value) ON CONFLICT (name) DO NOTHING")
                .param("name", name)
                .param("value", value)
                .update();
        return get(name).orElseThrow();
    }
}
