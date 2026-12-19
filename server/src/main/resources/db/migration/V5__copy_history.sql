-- Step 4: history of a copy (FR-34: lost or damaged copies are recorded in the history of the copy; FR-35 adds
-- loans, returns and renewals from step 7 on). Events are never changed, only added; they are synchronised to the
-- devices like the catalog.
CREATE TABLE copy_event (
    id          UUID PRIMARY KEY,
    library_id  UUID         NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    copy_id     UUID         NOT NULL REFERENCES copy (id) ON DELETE CASCADE,
    kind        VARCHAR(20)  NOT NULL,
    description VARCHAR(500) NOT NULL,
    occurred_at TIMESTAMPTZ  NOT NULL,
    version     BIGINT       NOT NULL
);
CREATE INDEX copy_event_library_version_idx ON copy_event (library_id, version);
CREATE INDEX copy_event_copy_idx ON copy_event (copy_id);
