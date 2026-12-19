-- Step 12: progress tracking (FR-59 - FR-63, FR-74 - FR-76, UC-15).

-- The reading or viewing progress of a media item (class Progress; association MediaItem - Progress 1 to 0..1, so the
-- media item identifies it). The personal rating of the class is media_item.personal_rating (step 11, decision 46).
CREATE TABLE progress (
    media_item_id    UUID PRIMARY KEY REFERENCES media_item (id) ON DELETE CASCADE,
    library_id       UUID          NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    -- NOT_STARTED, IN_PROGRESS or COMPLETED (Figure 3.15)
    status           VARCHAR(20)   NOT NULL,
    -- pages read or minutes watched in the current round, at most the total (FR-62)
    current_position INTEGER       NOT NULL,
    -- 1 for the first reading; a restart of a completed item begins the next round (UC-15 4a)
    round            INTEGER       NOT NULL,
    review           VARCHAR(2000),
    started_on       DATE,
    completed_on     DATE,
    -- the day of the last session of the round, or of the restart: the reading reminder counts from it (FR-74)
    last_session_on  DATE,
    created_at       TIMESTAMPTZ   NOT NULL,
    updated_at       TIMESTAMPTZ   NOT NULL,
    version          BIGINT        NOT NULL
);

CREATE INDEX progress_changes ON progress (library_id, version);
CREATE INDEX progress_status ON progress (library_id, status);

-- One reading or viewing session (class ProgressSession, composition Progress - ProgressSession), FR-59, FR-60, FR-76.
CREATE TABLE progress_session (
    id               UUID PRIMARY KEY,
    media_item_id    UUID         NOT NULL REFERENCES progress (media_item_id) ON DELETE CASCADE,
    round            INTEGER      NOT NULL,
    session_date     DATE         NOT NULL,
    -- pages read or minutes watched, as counted (FR-62)
    amount           INTEGER      NOT NULL,
    position_after   INTEGER      NOT NULL,
    -- the chapters completed or the scenes viewed (sectionsCompleted), as written by the librarian
    sections         VARCHAR(100),
    duration_minutes INTEGER,
    created_at       TIMESTAMPTZ  NOT NULL
);

CREATE INDEX progress_session_item ON progress_session (media_item_id, session_date);

-- FR-74: "where reading reminders are enabled" - on unless the librarian turns them off.
ALTER TABLE library ADD COLUMN reading_reminders BOOLEAN NOT NULL DEFAULT TRUE;
