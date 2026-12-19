package com.coastline.plms.web.security;

import java.time.Duration;

import com.coastline.plms.domain.account.UserSession;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseCookie;

/**
 * The session cookie of a device. HttpOnly (not readable by scripts), SameSite=Strict (not sent by other sites)
 * and Secure whenever the page was opened over HTTPS (e.g. through the tunnel or in production).
 */
public final class SessionCookie {

    public static final String NAME = "plms_session";

    private SessionCookie() {
    }

    public static String read(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie c : cookies) {
            if (NAME.equals(c.getName())) {
                return c.getValue();
            }
        }
        return null;
    }

    public static String create(String token, HttpServletRequest request) {
        return build(token, UserSession.LIFETIME, request);
    }

    public static String clear(HttpServletRequest request) {
        return build("", Duration.ZERO, request);
    }

    private static String build(String value, Duration maxAge, HttpServletRequest request) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(isHttps(request))
                .sameSite("Strict")
                .path("/api")
                .maxAge(maxAge)
                .build()
                .toString();
    }

    private static boolean isHttps(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        String forwarded = request.getHeader("X-Forwarded-Proto");
        return request.isSecure() || "https".equalsIgnoreCase(forwarded)
                || (origin != null && origin.startsWith("https://"));
    }
}
