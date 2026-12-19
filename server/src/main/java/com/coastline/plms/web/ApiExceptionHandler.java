package com.coastline.plms.web;

import java.util.Map;
import java.util.stream.Collectors;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Turns rule violations (NFR-17) into error answers with cause and next step (NFR-2). */
@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(DomainException.class)
    ResponseEntity<ApiError> domain(DomainException e) {
        return ResponseEntity.status(status(e.code()))
                .body(new ApiError(e.code().name(), e.getMessage(), e.hint(), e.details()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiError> invalid(MethodArgumentNotValidException e) {
        Map<String, Object> fields = e.getBindingResult().getFieldErrors().stream()
                .collect(Collectors.toMap(FieldError::getField,
                        f -> f.getDefaultMessage() == null ? "invalid" : f.getDefaultMessage(), (a, b) -> a));
        String first = fields.entrySet().stream().findFirst().map(en -> en.getKey() + ": " + en.getValue())
                .orElse("Some fields are not valid.");
        return ResponseEntity.badRequest().body(new ApiError(ErrorCode.VALIDATION.name(),
                "Some entries are missing or not valid (" + first + ").", "Correct the marked fields and try again.",
                Map.of("fields", fields)));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ApiError> unreadable(HttpMessageNotReadableException e) {
        return ResponseEntity.badRequest().body(ApiError.of(ErrorCode.VALIDATION.name(),
                "The request could not be read.", "Reload the page and try again."));
    }

    static HttpStatus status(ErrorCode code) {
        return switch (code) {
            case VALIDATION, PASSWORD_TOO_SHORT, TOKEN_INVALID, WRONG_CURRENT_PASSWORD -> HttpStatus.BAD_REQUEST;
            case UNAUTHENTICATED, INVALID_CREDENTIALS, SIGNED_OUT -> HttpStatus.UNAUTHORIZED;
            case FORBIDDEN, EMAIL_NOT_VERIFIED -> HttpStatus.FORBIDDEN;
            case NOT_FOUND -> HttpStatus.NOT_FOUND;
            case EMAIL_ALREADY_REGISTERED, TOKEN_ALREADY_USED, NOT_ALLOWED, METADATA_KEY_MISSING,
                    METADATA_KEY_INVALID, PATRON_BLOCKED, BORROWING_LIMIT_REACHED, COPY_NOT_AVAILABLE,
                    RENEWAL_NOT_ALLOWED, RESERVATION_NOT_ALLOWED, PAYMENT_TOO_LARGE, CONFLICT -> HttpStatus.CONFLICT;
            case METADATA_UNAVAILABLE, PUSH_FAILED -> HttpStatus.SERVICE_UNAVAILABLE;
            case TOKEN_EXPIRED -> HttpStatus.GONE;
            case LOGIN_BLOCKED -> HttpStatus.TOO_MANY_REQUESTS;
        };
    }
}
