-- Step 15: patron self-service (FR-8, UC-20, UC-10 and UC-11 by the patron, NFR-33).

-- FR-8: "where patron self-service is enabled" - the librarian turns it on; off by default.
ALTER TABLE library ADD COLUMN patron_self_service BOOLEAN NOT NULL DEFAULT FALSE;

-- The patron record a PATRON member logs in as. No foreign key: a restore (FR-68) deletes and inserts the patrons with
-- the same ids, and the login must survive it; a missing patron is checked at the login.
ALTER TABLE library_member ADD COLUMN patron_id UUID;
CREATE UNIQUE INDEX library_member_patron ON library_member (library_id, patron_id) WHERE patron_id IS NOT NULL;

-- The role of the session (LIBRARIAN or PATRON) and, for a patron, whose data it may see (NFR-33).
ALTER TABLE user_session ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'LIBRARIAN';
ALTER TABLE user_session ADD COLUMN patron_id UUID;

-- The invitation of a patron (link in an e-mail, the patron chooses a password).
ALTER TABLE account_token DROP CONSTRAINT account_token_purpose_check;
ALTER TABLE account_token ADD CONSTRAINT account_token_purpose_check
    CHECK (purpose IN ('VERIFY_EMAIL', 'RESET_PASSWORD', 'INVITE'));
