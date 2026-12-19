-- Step 2: accounts and access (RAD module M1: FR-1 – FR-3, FR-70 – FR-72).
-- Classes of the analysis model: Library, LibraryPolicy, User/Librarian and Device (here: user_session).

-- Library: the personal library as a whole. Every account owns exactly one library.
CREATE TABLE library (
    id         UUID PRIMARY KEY,
    name       VARCHAR(200) NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL
);

-- LibraryPolicy: the rules of the library (FR-65). Exactly one per library.
-- The default values are those of the RAD scenarios (Section 3.4.1).
CREATE TABLE library_policy (
    library_id            UUID PRIMARY KEY REFERENCES library (id) ON DELETE CASCADE,
    loan_period_days      INTEGER       NOT NULL,
    max_renewals          INTEGER       NOT NULL,
    borrowing_limit       INTEGER       NOT NULL,
    daily_fine_rate       NUMERIC(10, 2) NOT NULL,
    grace_period_days     INTEGER       NOT NULL,
    max_fine_per_loan     NUMERIC(10, 2) NOT NULL,
    blocking_threshold    NUMERIC(10, 2) NOT NULL,
    hold_period_days      INTEGER       NOT NULL,
    reminder_days         INTEGER       NOT NULL,
    reading_reminder_days INTEGER       NOT NULL,
    updated_at            TIMESTAMPTZ   NOT NULL
);

-- User: a person who can log in. The e-mail address is the login name (FR-1).
CREATE TABLE user_account (
    id                  UUID PRIMARY KEY,
    name                VARCHAR(200) NOT NULL,
    email               VARCHAR(320) NOT NULL,
    password_hash       VARCHAR(100) NOT NULL, -- salted BCrypt hash (NFR-27)
    email_verified_at   TIMESTAMPTZ,
    failed_login_count  INTEGER      NOT NULL DEFAULT 0, -- consecutive wrong passwords (FR-2)
    login_blocked_until TIMESTAMPTZ,
    created_at          TIMESTAMPTZ  NOT NULL
);
CREATE UNIQUE INDEX user_account_email_uq ON user_account (lower(email));

-- Role of a user in a library. In this release a user is the librarian of the library they registered;
-- patron logins (FR-8, patron self-service) are added in step 15.
CREATE TABLE library_member (
    library_id UUID        NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    user_id    UUID        NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    role       VARCHAR(20) NOT NULL CHECK (role IN ('LIBRARIAN', 'PATRON')),
    PRIMARY KEY (library_id, user_id)
);

-- Device: a browser or installed app on which a user is logged in. The session token is kept in an
-- HttpOnly cookie on the device; only its SHA-256 hash is stored here.
CREATE TABLE user_session (
    id           UUID PRIMARY KEY,
    user_id      UUID         NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    library_id   UUID         NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    token_hash   CHAR(64)     NOT NULL UNIQUE,
    device_name  VARCHAR(100) NOT NULL,
    platform     VARCHAR(40)  NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL,
    last_seen_at TIMESTAMPTZ  NOT NULL,
    expires_at   TIMESTAMPTZ  NOT NULL,
    revoked_at   TIMESTAMPTZ
);
CREATE INDEX user_session_user_idx ON user_session (user_id);

-- Single-use links sent by e-mail: e-mail verification (FR-70) and password reset (FR-71).
CREATE TABLE account_token (
    id         UUID PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES user_account (id) ON DELETE CASCADE,
    purpose    VARCHAR(20) NOT NULL CHECK (purpose IN ('VERIFY_EMAIL', 'RESET_PASSWORD')),
    token_hash CHAR(64)    NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ
);
CREATE INDEX account_token_user_idx ON account_token (user_id, purpose);
