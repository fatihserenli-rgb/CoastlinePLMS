package com.coastline.plms.application.account;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.account.PasswordRules;
import com.coastline.plms.domain.account.UserAccount;
import com.coastline.plms.domain.account.UserSession;
import com.coastline.plms.domain.library.Library;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.UserAccountRepository;
import com.coastline.plms.infrastructure.persistence.UserSessionRepository;
import com.coastline.plms.infrastructure.security.SecretTokens;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Control object LoginControl of the analysis model: UC-1 Log In (FR-1, FR-2, FR-3, FR-72). */
@Service
public class LoginControl {

    /** A session is written back to the database at most this often when it is used. */
    private static final Duration TOUCH_INTERVAL = Duration.ofMinutes(10);

    private final UserAccountRepository users;
    private final LibraryRepository libraries;
    private final UserSessionRepository sessions;
    private final PasswordEncoder passwords;
    private final SecretTokens tokens;
    private final Clock clock;

    public LoginControl(UserAccountRepository users, LibraryRepository libraries, UserSessionRepository sessions,
            PasswordEncoder passwords, SecretTokens tokens, Clock clock) {
        this.users = users;
        this.libraries = libraries;
        this.sessions = sessions;
        this.passwords = passwords;
        this.tokens = tokens;
        this.clock = clock;
    }

    /**
     * Checks e-mail and password and opens a session on the device. The counter of wrong passwords must be stored
     * even when the login is refused, so the transaction is not rolled back for rule violations.
     */
    @Transactional(noRollbackFor = DomainException.class)
    public LoginResult login(String email, String password, DeviceInfo device) {
        Instant now = clock.instant();
        UserAccount user = users.findByEmail(email).orElseThrow(LoginControl::invalidCredentials);

        if (user.isLoginBlocked(now)) {
            throw blocked(user.secondsUntilUnblocked(now));
        }
        if (!passwords.matches(password, user.passwordHash())) {
            UserAccount failed = user.withFailedLogin(now);
            users.update(failed);
            if (failed.isLoginBlocked(now)) {
                throw blocked(failed.secondsUntilUnblocked(now));
            }
            throw invalidCredentials();
        }
        if (!user.isEmailVerified()) {
            throw new DomainException(ErrorCode.EMAIL_NOT_VERIFIED, "Your e-mail address is not confirmed yet.",
                    "Open the link in the confirmation e-mail, or send the e-mail again.");
        }
        UserAccount ok = user.withSuccessfulLogin();
        users.update(ok);
        return openSession(ok, device);
    }

    /**
     * Opens a new session for a user whose identity has been checked (login or e-mail confirmation). A librarian
     * opens their library; a patron (FR-8) only the view of their own account, and only while the library allows it.
     */
    @Transactional
    public LoginResult openSession(UserAccount user, DeviceInfo device) {
        Optional<Library> owned = libraries.findOwnedBy(user.id());
        String raw = tokens.newToken();
        UserSession session;
        if (owned.isPresent()) {
            session = UserSession.open(user.id(), owned.get().id(), tokens.hash(raw), device.deviceName(),
                    device.platform(), clock.instant());
        } else {
            LibraryRepository.PatronMembership m = libraries.patronMembership(user.id())
                    .orElseThrow(() -> new IllegalStateException("User " + user.id() + " has no library"));
            if (!libraries.patronSelfService(m.libraryId())) {
                throw new DomainException(ErrorCode.NOT_ALLOWED, "Your library has not turned on patron self-service.",
                        "Ask the librarian to turn it on in the settings.");
            }
            session = UserSession.open(user.id(), m.libraryId(), tokens.hash(raw), device.deviceName(),
                    device.platform(), clock.instant(), CurrentUser.PATRON, m.patronId());
        }
        sessions.insert(session);
        return new LoginResult(raw, toCurrentUser(user, session));
    }

    /** Finds the user of a session cookie; empty if the session is unknown, expired or ended. */
    @Transactional
    public Optional<CurrentUser> authenticate(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            return Optional.empty();
        }
        Instant now = clock.instant();
        Optional<UserSession> found = sessions.findByTokenHash(tokens.hash(rawToken)).filter(s -> s.isActive(now));
        if (found.isEmpty()) {
            return Optional.empty();
        }
        UserSession session = found.get();
        if (Duration.between(session.lastSeenAt(), now).compareTo(TOUCH_INTERVAL) > 0) {
            sessions.touch(session.id(), now, now.plus(UserSession.LIFETIME));
        }
        return users.findById(session.userId()).map(u -> toCurrentUser(u, session));
    }

    /** UC-24 step 4: whether this session cookie belongs to a device that was signed out from another device. */
    @Transactional(readOnly = true)
    public boolean signedOutRemotely(String rawToken) {
        return rawToken != null && !rawToken.isBlank() && sessions.signedOutRemotely(tokens.hash(rawToken));
    }

    /** Ends the session on this device (FR-72). The client removes its local copy of the library. */
    @Transactional
    public void logout(CurrentUser user) {
        sessions.revoke(user.sessionId(), clock.instant());
    }

    /**
     * NFR-26 (KVKK): deletes the account with its library and all data – on the server, in the automatic backups and
     * the sessions of all devices (the devices remove their local copy when they reach the server again). The password
     * confirms the wish.
     */
    @Transactional
    public void deleteAccount(CurrentUser current, String password) {
        UserAccount user = users.findById(current.userId()).orElseThrow();
        if (password == null || !passwords.matches(password, user.passwordHash())) {
            throw new DomainException(ErrorCode.WRONG_CURRENT_PASSWORD, "The password is wrong.",
                    "Enter the password you use to log in.");
        }
        if (current.isPatron()) {
            throw new DomainException(ErrorCode.FORBIDDEN, "Only the librarian can delete the library.",
                    "Ask the librarian to remove your login.");
        }
        libraries.deletePatronLogins(current.libraryId(), null); // FR-8: the logins of the patrons go too
        libraries.delete(current.libraryId());
        users.delete(user.id());
    }

    /**
     * Replaces the password (FR-3). The sessions on the other devices are ended, so that somebody who knew the
     * old password is logged out everywhere.
     */
    @Transactional
    public void changePassword(CurrentUser current, String currentPassword, String newPassword) {
        UserAccount user = users.findById(current.userId()).orElseThrow();
        if (!passwords.matches(currentPassword, user.passwordHash())) {
            throw new DomainException(ErrorCode.WRONG_CURRENT_PASSWORD, "The current password is wrong.",
                    "Enter the password you use to log in now.");
        }
        PasswordRules.check(newPassword);
        users.update(user.withPasswordHash(passwords.encode(newPassword)));
        sessions.revokeAllOfUser(user.id(), current.sessionId(), clock.instant());
    }

    private CurrentUser toCurrentUser(UserAccount user, UserSession session) {
        return new CurrentUser(user.id(), session.libraryId(), session.id(), user.name(), user.email(),
                session.deviceName(), session.role() == null ? CurrentUser.LIBRARIAN : session.role(),
                session.patronId());
    }

    private static DomainException invalidCredentials() {
        return new DomainException(ErrorCode.INVALID_CREDENTIALS, "The e-mail address or the password is wrong.",
                "Check both and try again. After " + UserAccount.MAX_FAILED_LOGINS
                        + " wrong passwords in a row, login is blocked for "
                        + UserAccount.LOGIN_BLOCK.toSeconds() + " seconds.");
    }

    private static DomainException blocked(long seconds) {
        return new DomainException(ErrorCode.LOGIN_BLOCKED,
                "Too many wrong passwords. Login is blocked for " + seconds + " more seconds.",
                "Wait and try again, or use “Forgot password” to choose a new password.",
                Map.of("retryAfterSeconds", seconds));
    }
}
