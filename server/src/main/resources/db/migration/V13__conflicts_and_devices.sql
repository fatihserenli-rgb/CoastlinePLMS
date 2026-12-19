-- Step 13: conflict resolution, device management and offline robustness (FR-81, FR-82, UC-23, UC-24, NFR-6).

-- FR-81: a command that conflicts with a change made on another device is answered with CONFLICT and both versions
-- (details, JSON), so that the librarian can choose; a command sent again gets the same answer.
ALTER TABLE processed_command DROP CONSTRAINT processed_command_status_check;
ALTER TABLE processed_command ADD CONSTRAINT processed_command_status_check
    CHECK (status IN ('APPLIED', 'REJECTED', 'CONFLICT'));
ALTER TABLE processed_command ADD COLUMN details TEXT;

-- FR-81: two devices lent the same copy while offline and the librarian kept the loan of the device that synchronised
-- second: the first loan is cancelled (closed on its loan date and removed from the devices).
ALTER TABLE loan ADD COLUMN cancelled BOOLEAN NOT NULL DEFAULT FALSE;

-- FR-82, UC-24: why a session ended. REMOTE = signed out from the device list of another device: that device removes
-- its local copy of the library (UC-24 step 4). LOGOUT and PASSWORD (FR-3) keep unsent changes of the device (NFR-6).
ALTER TABLE user_session ADD COLUMN revoked_reason VARCHAR(20);
