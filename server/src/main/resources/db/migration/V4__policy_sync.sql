-- The library policy is synchronised to the devices like the catalog, so that the rules of the library are
-- available offline (needed by lending in step 7) and shown without asking the server.

ALTER TABLE library_policy ADD COLUMN version BIGINT NOT NULL DEFAULT 0;

-- Give every existing policy a version, so that devices that are already synchronised receive it.
UPDATE library_policy SET version = nextval('change_seq');
UPDATE library l SET version = GREATEST(l.version, p.version) FROM library_policy p WHERE p.library_id = l.id;
