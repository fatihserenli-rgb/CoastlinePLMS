-- Step 5: online metadata (FR-21 - FR-26). The accepted online metadata of a media item (class OnlineMetadata of
-- the analysis model, 0..1 per media item) is kept in the row of the item, so that it is synchronised with it.

ALTER TABLE media_item
    ADD COLUMN meta_source       VARCHAR(20),
    ADD COLUMN meta_synopsis     TEXT,
    ADD COLUMN meta_cover_image  VARCHAR(1000),
    ADD COLUMN meta_rating       NUMERIC(4, 2),
    ADD COLUMN meta_rating_scale SMALLINT,
    ADD COLUMN meta_rating_count INTEGER,
    ADD COLUMN meta_source_link  VARCHAR(1000),
    ADD COLUMN meta_retrieved_on DATE;

-- API keys of the online services, entered by the librarian in the settings (NFR-20). They stay on the server;
-- the devices only see whether a key is saved.
ALTER TABLE library
    ADD COLUMN omdb_api_key         VARCHAR(100),
    ADD COLUMN google_books_api_key VARCHAR(100);
