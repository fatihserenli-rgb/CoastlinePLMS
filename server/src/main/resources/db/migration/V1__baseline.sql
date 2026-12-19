-- Step 1: baseline of the PLMS database.
-- The domain tables (library, users, catalog, circulation, ...) are added by later migrations.
CREATE TABLE app_meta (
    meta_key   VARCHAR(64) PRIMARY KEY,
    meta_value TEXT        NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO app_meta (meta_key, meta_value) VALUES ('created_by', 'V1__baseline');
