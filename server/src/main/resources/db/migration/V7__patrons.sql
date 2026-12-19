-- Step 6: patrons (FR-4 - FR-7, UC-2). Patrons are never deleted, only deactivated, so that their history stays
-- (FR-6). The status Blocked is not stored: it follows from overdue loans and unpaid fines (step 8).

CREATE TABLE patron (
    id                UUID PRIMARY KEY,
    library_id        UUID         NOT NULL REFERENCES library (id) ON DELETE CASCADE,
    name              VARCHAR(200) NOT NULL,
    email             VARCHAR(254),
    phone             VARCHAR(30),
    status            VARCHAR(20)  NOT NULL,
    registration_date DATE         NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL,
    updated_at        TIMESTAMPTZ  NOT NULL,
    version           BIGINT       NOT NULL,
    CONSTRAINT patron_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE INDEX patron_changes ON patron (library_id, version);
-- one e-mail address per patron in a library (it will be the login of the patron in step 15)
CREATE UNIQUE INDEX patron_email ON patron (library_id, email) WHERE email IS NOT NULL;

