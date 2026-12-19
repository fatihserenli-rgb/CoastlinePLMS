package com.coastline.plms.web.security;

import java.io.IOException;
import java.util.List;

import com.coastline.plms.application.account.LoginControl;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** Looks up the session of the cookie and makes its user the current user of the request. */
public class SessionAuthenticationFilter extends OncePerRequestFilter {

    private final LoginControl login;

    /** Request attribute: the session of the cookie was ended from another device (UC-24). */
    public static final String SIGNED_OUT = "plms.signedOut";

    public SessionAuthenticationFilter(LoginControl login) {
        this.login = login;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String token = SessionCookie.read(request);
        if (token != null) {
            var user = login.authenticate(token);
            user.ifPresent(u -> SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken(u, null,
                            List.of(new SimpleGrantedAuthority("ROLE_" + u.role())))));
            if (user.isEmpty() && login.signedOutRemotely(token)) {
                request.setAttribute(SIGNED_OUT, Boolean.TRUE); // UC-24: the answer tells the device to remove its data
            }
        }
        chain.doFilter(request, response);
    }
}
