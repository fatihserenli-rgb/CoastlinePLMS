-- Step 8: reservations, fines and payments (FR-36 - FR-45, UC-9, UC-11, UC-12).

-- A patron's place in the queue of a media item (Figure 3.14: Waiting -> Ready -> Fulfilled / Cancelled / Expired).
-- The queue position is not stored: it is the order of the Waiting reservations of the item by requested_at, so
-- that cancelling one moves every following patron up by one (FR-40) without changing their rows.
CREATE TABLE reservation (
    id               UUID PRIMARY KEY,
    library_id       UUID        NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    media_item_id    UUID        NOT NULL REFERENCES media_item (id) ON DELETE CASCADE,
    patron_id        UUID        NOT NULL REFERENCES patron (id) ON DELETE CASCADE,
    request_date     DATE        NOT NULL,
    requested_at     TIMESTAMPTZ NOT NULL,
    status           VARCHAR(20) NOT NULL,
    -- while Ready: the copy that is held for the patron and the last day of the hold (FR-38)
    copy_id          UUID REFERENCES copy (id) ON DELETE SET NULL,
    hold_expiry_date DATE,
    -- the day the reservation was fulfilled, cancelled or expired
    closed_date      DATE,
    created_at       TIMESTAMPTZ NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL,
    version          BIGINT      NOT NULL
);

CREATE INDEX reservation_changes ON reservation (library_id, version);
CREATE INDEX reservation_queue ON reservation (media_item_id, requested_at) WHERE status IN ('WAITING', 'READY');
CREATE INDEX reservation_patron ON reservation (patron_id) WHERE status IN ('WAITING', 'READY');
-- one open reservation per patron and item (FR-37)
CREATE UNIQUE INDEX reservation_open ON reservation (media_item_id, patron_id) WHERE status IN ('WAITING', 'READY');

-- An amount charged to a patron for a late return or a lost copy (Figure 3.14: Unpaid -> PartiallyPaid -> Paid,
-- or Waived). Fines are never deleted.
CREATE TABLE fine (
    id                 UUID PRIMARY KEY,
    library_id         UUID           NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    patron_id          UUID           NOT NULL REFERENCES patron (id) ON DELETE CASCADE,
    loan_id            UUID REFERENCES loan (id) ON DELETE SET NULL,
    kind               VARCHAR(20)    NOT NULL,
    amount             NUMERIC(10, 2) NOT NULL,
    outstanding_amount NUMERIC(10, 2) NOT NULL,
    issue_date         DATE           NOT NULL,
    status             VARCHAR(20)    NOT NULL,
    waiver_reason      VARCHAR(500),
    -- the day of the last payment or of the waiver
    closed_date        DATE,
    created_at         TIMESTAMPTZ    NOT NULL,
    updated_at         TIMESTAMPTZ    NOT NULL,
    version            BIGINT         NOT NULL
);

CREATE INDEX fine_changes ON fine (library_id, version);
CREATE INDEX fine_patron ON fine (patron_id) WHERE status IN ('UNPAID', 'PARTIALLY_PAID');
-- one late fine per loan (the device may send the return twice)
CREATE UNIQUE INDEX fine_loan_kind ON fine (loan_id, kind) WHERE loan_id IS NOT NULL;

-- A payment that reduces the outstanding amount of a fine (FR-42). Sent to the devices as part of the fine.
CREATE TABLE payment (
    id           UUID PRIMARY KEY,
    library_id   UUID           NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    fine_id      UUID           NOT NULL REFERENCES fine (id) ON DELETE CASCADE,
    payment_date DATE           NOT NULL,
    amount       NUMERIC(10, 2) NOT NULL,
    created_at   TIMESTAMPTZ    NOT NULL
);

CREATE INDEX payment_fine ON payment (fine_id, created_at);
