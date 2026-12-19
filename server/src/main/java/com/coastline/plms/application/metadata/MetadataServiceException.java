package com.coastline.plms.application.metadata;

/** An online service did not deliver a result (thrown by the gateways, translated by MetadataLookupControl). */
public class MetadataServiceException extends RuntimeException {

    public enum Reason {
        /** no connection or no answer in time */
        UNREACHABLE,
        /** the service answered, but within the time limit no complete result was possible */
        TIMEOUT,
        /** the service refuses requests because a quota or limit is reached */
        LIMIT_REACHED,
        /** the API key is not accepted */
        KEY_INVALID,
        /** an unexpected answer */
        FAILED
    }

    private final Reason reason;

    public MetadataServiceException(Reason reason, String detail) {
        super(detail);
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
