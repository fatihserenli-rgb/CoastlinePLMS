package com.coastline.plms.web.security;

import java.io.IOException;
import java.util.Set;

import com.coastline.plms.web.ApiError;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Protection against cross-site request forgery: every request that changes data must carry the header
 * {@code X-PLMS-Client}. Browsers do not let other web sites add this header, and the SameSite cookie is not
 * sent to them either.
 */
public class ClientHeaderFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-PLMS-Client";
    private static final Set<String> SAFE = Set.of("GET", "HEAD", "OPTIONS");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        boolean api = request.getRequestURI().startsWith("/api/");
        if (api && !SAFE.contains(request.getMethod()) && request.getHeader(HEADER) == null) {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write(ApiError.of("FORBIDDEN", "The request did not come from the PLMS app.",
                    "Use the PLMS app to make changes.").toJson());
            return;
        }
        chain.doFilter(request, response);
    }
}
