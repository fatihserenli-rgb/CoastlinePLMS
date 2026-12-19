package com.coastline.plms.domain;

/**
 * Kinds of rule violations. The web layer turns each one into an HTTP status and a user message
 * with its cause and a possible next step (NFR-2, NFR-17).
 */
public enum ErrorCode {
    VALIDATION,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    EMAIL_ALREADY_REGISTERED,
    PASSWORD_TOO_SHORT,
    INVALID_CREDENTIALS,
    LOGIN_BLOCKED,
    EMAIL_NOT_VERIFIED,
    TOKEN_INVALID,
    TOKEN_EXPIRED,
    TOKEN_ALREADY_USED,
    WRONG_CURRENT_PASSWORD,
    /** The action is not possible in the current state (e.g. removing a copy that is on loan). */
    NOT_ALLOWED,
    /** An online service (Google Books, OMDb) could not deliver a result (FR-25). */
    METADATA_UNAVAILABLE,
    /** No API key for the online service is saved (NFR-20). */
    METADATA_KEY_MISSING,
    /** The online service does not accept the API key. */
    METADATA_KEY_INVALID,
    /** FR-28, FR-44: the patron has an overdue loan or unpaid fines above the blocking threshold. */
    PATRON_BLOCKED,
    /** FR-28: the patron already has as many active loans as the policy allows. */
    BORROWING_LIMIT_REACHED,
    /** FR-28: the copy is neither Available nor held for the patron. */
    COPY_NOT_AVAILABLE,
    /** FR-33: maximum renewals reached or a reservation is waiting. */
    RENEWAL_NOT_ALLOWED,
    /** FR-37: a copy is available, or the patron already has the item or a reservation for it. */
    RESERVATION_NOT_ALLOWED,
    /** UC-12 2a: the payment is larger than the outstanding amount of the fine. */
    PAYMENT_TOO_LARGE,
    /** FR-53: the push service of the browser did not accept a notification. */
    PUSH_FAILED,
    /** FR-81: the change conflicts with a change made on another device; the librarian chooses the version. */
    CONFLICT,
    /** UC-24: this device was signed out from the device list of another device; it removes its local data. */
    SIGNED_OUT
}
