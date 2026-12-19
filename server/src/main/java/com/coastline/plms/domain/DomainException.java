package com.coastline.plms.domain;

import java.util.Map;

/**
 * Signals that a business rule was violated (NFR-17). Carries the cause ({@link #getMessage()})
 * and a possible next step ({@link #hint()}) for the user (NFR-2).
 */
public class DomainException extends RuntimeException {

    private final ErrorCode code;
    private final String hint;
    private final Map<String, Object> details;

    public DomainException(ErrorCode code, String message, String hint) {
        this(code, message, hint, Map.of());
    }

    public DomainException(ErrorCode code, String message, String hint, Map<String, Object> details) {
        super(message);
        this.code = code;
        this.hint = hint;
        this.details = Map.copyOf(details);
    }

    public ErrorCode code() {
        return code;
    }

    public String hint() {
        return hint;
    }

    public Map<String, Object> details() {
        return details;
    }
}
