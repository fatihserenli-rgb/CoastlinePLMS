package com.coastline.plms.web;

import java.util.Map;

/**
 * Error answer of the REST interface. {@code message} states the cause and {@code hint} a possible next step
 * (NFR-2); the client shows both.
 */
public record ApiError(String code, String message, String hint, Map<String, Object> details) {

    public static ApiError of(String code, String message, String hint) {
        return new ApiError(code, message, hint, Map.of());
    }

    /** Hand-written JSON for the security filters, which run outside of Spring MVC. */
    public String toJson() {
        return "{\"code\":\"" + esc(code) + "\",\"message\":\"" + esc(message) + "\",\"hint\":\"" + esc(hint)
                + "\",\"details\":{}}";
    }

    private static String esc(String s) {
        return s == null ? "" : s.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}
