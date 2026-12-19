-- Step 7: lending, returning and renewing (FR-27 - FR-35, UC-7, UC-8, UC-10).
--
-- A loan keeps the policy values that were valid when it was created (roadmap decision 4, FR-65): renewals and
-- (from step 8 on) fines are computed with these values, even if the policy is changed later. Loans are never
-- deleted; a closed loan is the history of the copy and of the patron (FR-35).

CREATE TABLE loan (
    id                 UUID PRIMARY KEY,
    library_id         UUID          NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    copy_id            UUID          NOT NULL REFERENCES copy (id) ON DELETE CASCADE,
    media_item_id      UUID          NOT NULL REFERENCES media_item (id) ON DELETE CASCADE,
    patron_id          UUID          NOT NULL REFERENCES patron (id) ON DELETE CASCADE,
    loan_date          DATE          NOT NULL,
    due_date           DATE          NOT NULL,
    return_date        DATE,
    renewal_count      INTEGER       NOT NULL DEFAULT 0,
    -- UC-8 1a: the copy was lost during the loan; the loan was closed with the report of the loss
    lost               BOOLEAN       NOT NULL DEFAULT FALSE,
    -- copy of the policy (decision 4)
    loan_period_days   INTEGER       NOT NULL,
    max_renewals       INTEGER       NOT NULL,
    daily_fine_rate    NUMERIC(10, 2) NOT NULL,
    grace_period_days  INTEGER       NOT NULL,
    max_fine_per_loan  NUMERIC(10, 2) NOT NULL,
    created_at         TIMESTAMPTZ   NOT NULL,
    updated_at         TIMESTAMPTZ   NOT NULL,
    version            BIGINT        NOT NULL
);

CREATE INDEX loan_changes ON loan (library_id, version);
CREATE INDEX loan_patron ON loan (patron_id) WHERE return_date IS NULL;
-- a copy can be on loan only once at a time
CREATE UNIQUE INDEX loan_active_copy ON loan (copy_id) WHERE return_date IS NULL;

-- Developer clock (step 7): moves the date of one library, so that due dates, overdue loans and (later) fines can
-- be tried without waiting. Only used when the developer tools are turned on (plms.dev-tools). The offset is
-- synchronised to the devices (type "libraryClock"), so that they compute "today" in the same way.
ALTER TABLE library ADD COLUMN clock_offset_seconds BIGINT NOT NULL DEFAULT 0;
ALTER TABLE library ADD COLUMN clock_version BIGINT NOT NULL DEFAULT 0;
