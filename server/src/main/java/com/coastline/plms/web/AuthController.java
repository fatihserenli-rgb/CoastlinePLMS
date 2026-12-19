package com.coastline.plms.web;

import java.util.Map;
import java.util.UUID;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.account.DeviceInfo;
import com.coastline.plms.application.account.LoginControl;
import com.coastline.plms.application.account.LoginResult;
import com.coastline.plms.application.account.PasswordResetControl;
import com.coastline.plms.application.account.RegistrationControl;
import com.coastline.plms.application.library.LibraryControl;
import com.coastline.plms.web.security.SessionCookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** REST interface of module M1 – accounts and access (UC-1, UC-21, UC-22). */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    /** Answer for requests whose result must not reveal whether an address is registered (UC-22, 1a). */
    private static final Map<String, String> SENT_IF_REGISTERED = Map.of("message",
            "If an account exists for this address, we have sent an e-mail to it.");

    private final RegistrationControl registration;
    private final LoginControl login;
    private final PasswordResetControl passwordReset;
    private final LibraryControl library;
    private final PublicUrlResolver urls;

    private final com.coastline.plms.application.selfservice.SelfServiceControl selfService;

    public AuthController(RegistrationControl registration, LoginControl login, PasswordResetControl passwordReset,
            LibraryControl library, PublicUrlResolver urls,
            com.coastline.plms.application.selfservice.SelfServiceControl selfService) {
        this.selfService = selfService;
        this.registration = registration;
        this.login = login;
        this.passwordReset = passwordReset;
        this.library = library;
        this.urls = urls;
    }

    // ---- requests ----

    public record RegisterRequest(@NotBlank @Size(max = 200) String name, @NotBlank @Email @Size(max = 320) String email,
            @NotBlank @Size(max = 200) String password) {
    }

    public record EmailRequest(@NotBlank @Email String email) {
    }

    public record LoginRequest(@NotBlank String email, @NotBlank String password, String deviceName, String platform) {
    }

    public record VerifyRequest(@NotBlank String token, String deviceName, String platform) {
    }

    public record ChangePasswordRequest(@NotBlank String currentPassword, @NotBlank @Size(max = 200) String newPassword) {
    }

    public record ResetPasswordRequest(@NotBlank String token, @NotBlank @Size(max = 200) String newPassword) {
    }

    // ---- answers ----

    /** {@code role}: LIBRARIAN or PATRON (FR-8); {@code patron}: the patron record of a patron login. */
    public record MeResponse(UserView user, LibraryView library, SessionView session, String role,
            PatronView patron) {
    }

    public record PatronView(UUID id) {
    }

    public record UserView(UUID id, String name, String email) {
    }

    public record LibraryView(UUID id, String name) {
    }

    public record SessionView(UUID id, String deviceName) {
    }

    // ---- endpoints ----

    /** UC-21 Register Account (FR-70). */
    @PostMapping("/register")
    public ResponseEntity<Map<String, String>> register(@Valid @RequestBody RegisterRequest r,
            HttpServletRequest request) {
        registration.register(r.name(), r.email(), r.password(), urls.linkBase(request));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("email", r.email().trim()));
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<Map<String, String>> resendVerification(@Valid @RequestBody EmailRequest r,
            HttpServletRequest request) {
        registration.resendVerification(r.email(), urls.linkBase(request));
        return ResponseEntity.accepted().body(SENT_IF_REGISTERED);
    }

    /** UC-21 step 5: confirms the address and logs the user in. */
    @PostMapping("/verify-email")
    public ResponseEntity<MeResponse> verifyEmail(@Valid @RequestBody VerifyRequest r, HttpServletRequest request) {
        LoginResult result = registration.verifyEmail(r.token(), new DeviceInfo(r.deviceName(), r.platform()));
        return loggedIn(result, request);
    }

    /** UC-1 Log In (FR-1, FR-2). */
    @PostMapping("/login")
    public ResponseEntity<MeResponse> login(@Valid @RequestBody LoginRequest r, HttpServletRequest request) {
        LoginResult result = login.login(r.email(), r.password(), new DeviceInfo(r.deviceName(), r.platform()));
        return loggedIn(result, request);
    }

    /** FR-72: ends the session on this device. */
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@AuthenticationPrincipal CurrentUser user, HttpServletRequest request) {
        login.logout(user);
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, SessionCookie.clear(request)).build();
    }

    @GetMapping("/me")
    public MeResponse me(@AuthenticationPrincipal CurrentUser user) {
        return toMe(user);
    }

    /** FR-3. */
    @PostMapping("/change-password")
    public ResponseEntity<Void> changePassword(@AuthenticationPrincipal CurrentUser user,
            @Valid @RequestBody ChangePasswordRequest r) {
        login.changePassword(user, r.currentPassword(), r.newPassword());
        return ResponseEntity.noContent().build();
    }

    public record DeleteAccountRequest(String password) {
    }

    /** NFR-26: the account, the library and all its data are deleted. */
    @PostMapping("/delete-account")
    public ResponseEntity<Void> deleteAccount(@AuthenticationPrincipal CurrentUser user,
            @RequestBody DeleteAccountRequest r, HttpServletRequest request) {
        login.deleteAccount(user, r.password());
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, SessionCookie.clear(request)).build();
    }

    /** FR-8: what the invitation page shows. */
    @GetMapping("/invitation")
    public com.coastline.plms.application.selfservice.SelfServiceControl.Invitation invitation(
            @org.springframework.web.bind.annotation.RequestParam String token) {
        return selfService.invitation(token);
    }

    public record AcceptInvitationRequest(@NotBlank String token, @NotBlank @Size(max = 200) String password,
            String deviceName, String platform) {
    }

    /** FR-8: the patron chooses a password and is logged in. */
    @PostMapping("/accept-invitation")
    public ResponseEntity<MeResponse> acceptInvitation(@Valid @RequestBody AcceptInvitationRequest r,
            HttpServletRequest request) {
        return loggedIn(selfService.accept(r.token(), r.password(), new DeviceInfo(r.deviceName(), r.platform())),
                request);
    }

    /** UC-22 step 1–2 (FR-71). */
    @PostMapping("/forgot-password")
    public ResponseEntity<Map<String, String>> forgotPassword(@Valid @RequestBody EmailRequest r,
            HttpServletRequest request) {
        passwordReset.requestReset(r.email(), urls.linkBase(request));
        return ResponseEntity.accepted().body(SENT_IF_REGISTERED);
    }

    /** UC-22 step 3–4. */
    @PostMapping("/reset-password")
    public ResponseEntity<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest r) {
        passwordReset.resetPassword(r.token(), r.newPassword());
        return ResponseEntity.noContent().build();
    }

    private ResponseEntity<MeResponse> loggedIn(LoginResult result, HttpServletRequest request) {
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, SessionCookie.create(result.sessionToken(), request))
                .body(toMe(result.user()));
    }

    private MeResponse toMe(CurrentUser user) {
        var lib = library.overview(user.libraryId()).library();
        return new MeResponse(new UserView(user.userId(), user.name(), user.email()),
                new LibraryView(lib.id(), lib.name()), new SessionView(user.sessionId(), user.deviceName()),
                user.role(), user.patronId() == null ? null : new PatronView(user.patronId()));
    }
}
