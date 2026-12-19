package com.coastline.plms.web;

import java.util.List;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Decides the address used in e-mail links. If the request comes from a known address of the app (the dev server,
 * the preview server or the phone tunnel), the link points there; otherwise to the configured public address.
 */
@Component
public class PublicUrlResolver {

    private final String publicUrl;
    private final List<Pattern> allowed;

    public PublicUrlResolver(@Value("${plms.public-url}") String publicUrl,
            @Value("${plms.allowed-origins}") List<String> allowedOrigins) {
        this.publicUrl = strip(publicUrl);
        this.allowed = allowedOrigins.stream()
                .map(o -> Pattern.compile(Pattern.quote(o.trim()).replace("*", "\\E[a-z0-9-]+\\Q")))
                .toList();
    }

    public String linkBase(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin != null && allowed.stream().anyMatch(p -> p.matcher(origin).matches())) {
            return strip(origin);
        }
        return publicUrl;
    }

    private static String strip(String url) {
        return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }
}
