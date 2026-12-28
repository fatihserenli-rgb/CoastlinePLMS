package com.coastline.plms.web.security;

import com.coastline.plms.application.account.LoginControl;
import com.coastline.plms.web.ApiError;
import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

/**
 * Access rules of the REST interface: account functions and the system status are public, everything else under
 * /api requires a logged-in user (FR-1: no library data before login).
 */
@Configuration
public class SecurityConfig {

    private static final String[] PUBLIC = {
        "/api/system/**",
        "/api/auth/register",
        "/api/auth/resend-verification",
        "/api/auth/verify-email",
        "/api/auth/login",
        "/api/auth/forgot-password",
        "/api/auth/reset-password",
        "/api/auth/invitation",
        "/api/auth/accept-invitation",
        "/actuator/health",
        "/error",
    };

    /**
     * Only the own address may run scripts; images also from the online services (covers, FR-26). Besides the own
     * address only the hosts of the covers may be called: the service worker fetches the covers to keep them for
     * offline use (runtimeCaching in client/vite.config.ts lists the same hosts).
     * Mantine sets styles inline. No framing (clickjacking).
     */
    static final String CONTENT_SECURITY_POLICY = "default-src 'self'; script-src 'self'; "
            + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob:; "
            + "connect-src 'self' https://books.google.com https://*.googleusercontent.com https://m.media-amazon.com; "
            + "font-src 'self' data:; worker-src 'self'; manifest-src 'self'; object-src 'none'; "
            + "base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

    /** The camera for the barcode (NFR-21); nothing else. */
    static final String PERMISSIONS_POLICY = "camera=(self), microphone=(), geolocation=(), payment=(), usb=()";

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, LoginControl login) throws Exception {
        http
                .csrf(c -> c.disable()) // replaced by ClientHeaderFilter + SameSite cookie
                .httpBasic(c -> c.disable())
                .formLogin(c -> c.disable())
                .logout(c -> c.disable())
                .requestCache(c -> c.disable())
                // step 16: security headers (X-Content-Type-Options, X-Frame-Options and – over HTTPS – HSTS come
                // with Spring Security)
                .headers(h -> h
                        .contentSecurityPolicy(csp -> csp.policyDirectives(CONTENT_SECURITY_POLICY))
                        .referrerPolicy(r -> r.policy(
                                org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter
                                        .ReferrerPolicy.SAME_ORIGIN))
                        .addHeaderWriter(new org.springframework.security.web.header.writers.StaticHeadersWriter(
                                "Permissions-Policy", PERMISSIONS_POLICY)))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        // the second dispatch of streamed answers (live updates) was authorised on the first one
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                        .requestMatchers(PUBLIC).permitAll()
                        // FR-8, NFR-33: a patron reaches only the own account and the catalog view for patrons
                        .requestMatchers("/api/patron/**").hasRole("PATRON")
                        .requestMatchers("/api/auth/me", "/api/auth/logout", "/api/auth/change-password")
                        .authenticated()
                        .requestMatchers("/api/**").hasRole("LIBRARIAN")
                        .anyRequest().permitAll())
                .addFilterBefore(new ClientHeaderFilter(), UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(new SessionAuthenticationFilter(login), UsernamePasswordAuthenticationFilter.class)
                .exceptionHandling(e -> e.accessDeniedHandler((request, response, ex) -> {
                    response.setStatus(403);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.setCharacterEncoding("UTF-8");
                    response.getWriter().write(ApiError.of("FORBIDDEN", "This is not available to your account.",
                            "Patrons can see their own account and the catalog.").toJson());
                }).authenticationEntryPoint((request, response, ex) -> {
                    response.setStatus(401);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.setCharacterEncoding("UTF-8");
                    response.getWriter().write(request.getAttribute(SessionAuthenticationFilter.SIGNED_OUT) != null
                            ? ApiError.of("SIGNED_OUT", "This device was signed out from another device.",
                                    "Log in again to use PLMS on this device.").toJson()
                            : ApiError.of("UNAUTHENTICATED", "You are not logged in.",
                                    "Log in with your e-mail address and password.").toJson());
                }));
        return http.build();
    }

    /** Logins are handled by LoginControl; this prevents Spring Boot from creating a default user. */
    @Bean
    UserDetailsService noUserDetails() {
        return username -> {
            throw new UsernameNotFoundException(username);
        };
    }
}
