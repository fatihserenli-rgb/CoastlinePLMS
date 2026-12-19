package com.coastline.plms.domain.patron;

/**
 * The stored status of a patron. Blocked (overdue loan or unpaid fines above the threshold) is derived from the
 * loans and fines and is not stored (step 8).
 */
public enum PatronStatus {
    ACTIVE,
    DEACTIVATED
}
