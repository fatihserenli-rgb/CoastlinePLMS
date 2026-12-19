package com.coastline.plms.domain.progress;

/** Enumeration ProgressStatus (Figure 3.15): NotStarted → InProgress → Completed; a restart leads back to InProgress. */
public enum ProgressStatus {
    NOT_STARTED,
    IN_PROGRESS,
    COMPLETED
}
