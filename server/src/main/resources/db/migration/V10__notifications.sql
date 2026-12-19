-- Step 9: clock and notifications (FR-39, FR-47, FR-49 - FR-54, UC-16, NFR-16).

-- A message to the librarian about a due, overdue, ready or expired item or about low stock (class Notification).
-- dedup_key makes each notification unique: a due-soon notification once per due date (decision 9), an overdue one
-- once per day (FR-51), a ready / expired one once per reservation.
CREATE TABLE notification (
    id             UUID PRIMARY KEY,
    library_id     UUID         NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    type           VARCHAR(30)  NOT NULL,
    message        VARCHAR(500) NOT NULL,
    created_on     TIMESTAMPTZ  NOT NULL,
    is_read        BOOLEAN      NOT NULL DEFAULT FALSE,
    dedup_key      VARCHAR(200) NOT NULL,
    -- what the notification is about (links in the app); no foreign keys, the notification outlives them
    loan_id        UUID,
    reservation_id UUID,
    media_item_id  UUID,
    patron_id      UUID,
    -- FR-54: the reminder e-mail to the patron (SENT, FAILED, NO_ADDRESS or null = no e-mail for this type / turned off)
    email_status   VARCHAR(20),
    email_to       VARCHAR(254),
    email_error    VARCHAR(300),
    version        BIGINT       NOT NULL
);

CREATE INDEX notification_changes ON notification (library_id, version);
CREATE UNIQUE INDEX notification_dedup ON notification (library_id, dedup_key);

-- FR-53: the devices that receive notifications of the device (Web Push). One row per browser subscription; it
-- belongs to the device session, so that it ends with the logout.
CREATE TABLE push_subscription (
    id          UUID PRIMARY KEY,
    library_id  UUID          NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    session_id  UUID          NOT NULL REFERENCES user_session (id) ON DELETE CASCADE,
    endpoint    VARCHAR(1000) NOT NULL UNIQUE,
    p256dh      VARCHAR(200)  NOT NULL,
    auth        VARCHAR(100)  NOT NULL,
    created_at  TIMESTAMPTZ   NOT NULL,
    last_sent_at TIMESTAMPTZ,
    last_error  VARCHAR(300)
);

CREATE INDEX push_subscription_library ON push_subscription (library_id);

-- FR-54: e-mail reminders to the patrons are sent only when the librarian turns them on.
ALTER TABLE library ADD COLUMN email_reminders BOOLEAN NOT NULL DEFAULT FALSE;

-- Settings of the server itself, e.g. the VAPID key pair of Web Push (created at the first start).
CREATE TABLE app_setting (
    name  VARCHAR(100) PRIMARY KEY,
    value TEXT         NOT NULL
);
