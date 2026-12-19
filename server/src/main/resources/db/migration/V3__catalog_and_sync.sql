-- Step 3: catalog (FR-9 – FR-12, FR-15) and synchronisation (FR-66, FR-78 – FR-80, UC-23).
--
-- Synchronisation: every row of library data carries a version. All changes of a library are made while the
-- library row is locked (SELECT … FOR UPDATE), and each change takes the next value of change_seq. Versions of
-- one library therefore grow in the order in which the changes were committed, and a device only has to ask for
-- "everything with a version greater than the last one I have". Removed rows are kept as tombstones (deleted_at)
-- so that the removal reaches the other devices.

CREATE SEQUENCE change_seq;

ALTER TABLE library ADD COLUMN version BIGINT NOT NULL DEFAULT 0;

-- MediaItem {abstract} with its kinds Book and DVD (analysis model, Figure 3.5), stored in one table.
CREATE TABLE media_item (
    id                  UUID PRIMARY KEY,
    library_id          UUID         NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    kind                VARCHAR(10)  NOT NULL CHECK (kind IN ('BOOK', 'DVD')),
    title               VARCHAR(300) NOT NULL,
    genre               VARCHAR(100),
    language            VARCHAR(50),
    release_year        INTEGER, -- publication year of a book, release year of a DVD
    tags                TEXT[]       NOT NULL DEFAULT '{}',
    notes               TEXT,
    low_stock_threshold INTEGER      NOT NULL DEFAULT 0,
    -- Book
    isbn                VARCHAR(13),
    authors             TEXT[]       NOT NULL DEFAULT '{}',
    publisher           VARCHAR(200),
    page_count          INTEGER,
    -- DVD
    director            VARCHAR(200),
    studio              VARCHAR(200),
    runtime_minutes     INTEGER,
    disc_format         VARCHAR(20),
    created_at          TIMESTAMPTZ  NOT NULL,
    updated_at          TIMESTAMPTZ  NOT NULL,
    deleted_at          TIMESTAMPTZ,
    version             BIGINT       NOT NULL
);
CREATE INDEX media_item_library_version_idx ON media_item (library_id, version);
CREATE INDEX media_item_library_isbn_idx ON media_item (library_id, isbn);

-- Copy: one physical exemplar of a media item (FR-12).
CREATE TABLE copy (
    id               UUID PRIMARY KEY,
    library_id       UUID        NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    media_item_id    UUID        NOT NULL REFERENCES media_item (id) ON DELETE CASCADE,
    shelf_location   VARCHAR(50),
    condition        VARCHAR(10) NOT NULL CHECK (condition IN ('NEW', 'GOOD', 'WORN', 'DAMAGED')),
    status           VARCHAR(10) NOT NULL CHECK (status IN ('AVAILABLE', 'ON_LOAN', 'HELD', 'LOST')),
    acquisition_date DATE,
    created_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    deleted_at       TIMESTAMPTZ,
    version          BIGINT      NOT NULL
);
CREATE INDEX copy_library_version_idx ON copy (library_id, version);
CREATE INDEX copy_media_item_idx ON copy (media_item_id);

-- Commands received from devices. A device may send a command again if it did not get the answer (e.g. the
-- connection broke); the stored result is then returned instead of applying the command twice.
CREATE TABLE processed_command (
    command_id   UUID PRIMARY KEY,
    library_id   UUID        NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    session_id   UUID,
    command_type VARCHAR(50) NOT NULL,
    status       VARCHAR(10) NOT NULL CHECK (status IN ('APPLIED', 'REJECTED')),
    error_code   VARCHAR(50),
    error_text   TEXT,
    error_hint   TEXT,
    processed_at TIMESTAMPTZ NOT NULL
);

-- Device.lastSyncedOn of the analysis model (shown in the device list, FR-82).
ALTER TABLE user_session ADD COLUMN last_synced_at TIMESTAMPTZ;
