-- Step 14: backup, restore, CSV export / import, automatic backups and deletion of personal data
-- (FR-67 - FR-69, FR-77, NFR-5, NFR-7, NFR-22, NFR-26, UC-19).

-- FR-68: a restore replaces all library data. The devices notice the new epoch with their next download, remove their
-- local copy and download the library again.
ALTER TABLE library ADD COLUMN data_epoch INTEGER NOT NULL DEFAULT 0;

-- NFR-7: the automatic backups of a library (the seven most recent are kept), as gzip-compressed backup files.
CREATE TABLE auto_backup (
    id          UUID PRIMARY KEY,
    library_id  UUID        NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL,
    -- DAILY, or BEFORE_RESTORE: the data as it was before a restore (so that a mistaken restore can be undone)
    reason      VARCHAR(20) NOT NULL,
    size_bytes  INTEGER     NOT NULL,
    content     BYTEA       NOT NULL
);

CREATE INDEX auto_backup_library ON auto_backup (library_id, created_at DESC);

-- NFR-26: the personal data of the patron was deleted (KVKK); the loans stay for the history without the person.
ALTER TABLE patron ADD COLUMN erased_on DATE;
ALTER TABLE patron DROP CONSTRAINT patron_contact;
ALTER TABLE patron ADD CONSTRAINT patron_contact CHECK (email IS NOT NULL OR phone IS NOT NULL OR erased_on IS NOT NULL);
