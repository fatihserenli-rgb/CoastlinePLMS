package com.coastline.plms.application.sync;

import java.util.Map;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;

/**
 * FR-81, UC-23 4a: the command conflicts with a change made on another device. It is not applied; the device shows
 * both versions ({@link #details()}: "kind" EDIT with the fields, or LOAN with the other loan) and the librarian
 * chooses the one to keep.
 */
public class ConflictException extends DomainException {

    public ConflictException(String message, Map<String, Object> details) {
        super(ErrorCode.CONFLICT, message, "Choose the version to keep.", details);
    }
}
