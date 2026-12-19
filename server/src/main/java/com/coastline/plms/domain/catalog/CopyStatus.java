package com.coastline.plms.domain.catalog;

/** Status of a copy (enumeration CopyStatus, Figure 3.7; state machine Figure 3.13). */
public enum CopyStatus {
    AVAILABLE,
    ON_LOAN,
    HELD,
    LOST
}
