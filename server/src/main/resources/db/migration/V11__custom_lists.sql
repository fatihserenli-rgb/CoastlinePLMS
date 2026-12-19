-- Step 11: custom lists and suggestions (FR-55 - FR-58, FR-73, UC-14), and the personal rating used for sorting.

-- The librarian's own rating of an item, 1 - 5 stars (FR-58: sorting by personal rating). Class Progress has the
-- attribute personalRating (FR-63); one progress per item in a personal library, so it is kept with the item and the
-- progress tracking of step 12 asks for it when an item is completed.
ALTER TABLE media_item ADD COLUMN personal_rating INTEGER CHECK (personal_rating BETWEEN 1 AND 5);

-- A named, ordered list of media items (class CustomList). Removed lists stay as tombstones for the synchronisation.
CREATE TABLE custom_list (
    id          UUID PRIMARY KEY,
    library_id  UUID         NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    name        VARCHAR(100) NOT NULL,
    -- the name as compared for uniqueness (trimmed, lower case): FR-55, UC-14 1a
    name_key    VARCHAR(100) NOT NULL,
    description VARCHAR(500),
    -- FR-58: MANUAL (the order of the entries), TITLE, CREATOR, DATE_ADDED or RATING
    sort_order  VARCHAR(20)  NOT NULL,
    created_on  DATE         NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL,
    updated_at  TIMESTAMPTZ  NOT NULL,
    deleted_at  TIMESTAMPTZ,
    version     BIGINT       NOT NULL
);

CREATE INDEX custom_list_changes ON custom_list (library_id, version);
CREATE UNIQUE INDEX custom_list_name ON custom_list (library_id, name_key) WHERE deleted_at IS NULL;

-- Association CustomList - MediaItem {ordered}: an item may be in several lists (FR-56).
CREATE TABLE custom_list_entry (
    list_id       UUID        NOT NULL REFERENCES custom_list (id) ON DELETE CASCADE,
    media_item_id UUID        NOT NULL REFERENCES media_item (id) ON DELETE CASCADE,
    position      INTEGER     NOT NULL,
    added_at      TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (list_id, media_item_id)
);

CREATE INDEX custom_list_entry_item ON custom_list_entry (media_item_id);
