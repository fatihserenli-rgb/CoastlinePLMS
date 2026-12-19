package com.coastline.plms.application.selfservice;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import com.coastline.plms.application.account.AccountMails;
import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.account.DeviceInfo;
import com.coastline.plms.application.account.LoginControl;
import com.coastline.plms.application.account.LoginResult;
import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.account.AccountToken;
import com.coastline.plms.domain.account.PasswordRules;
import com.coastline.plms.domain.account.TokenPurpose;
import com.coastline.plms.domain.account.UserAccount;
import com.coastline.plms.domain.patron.Patron;
import com.coastline.plms.domain.patron.PatronRules;
import com.coastline.plms.infrastructure.persistence.AccountTokenRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.PatronRepository;
import com.coastline.plms.infrastructure.persistence.UserAccountRepository;
import com.coastline.plms.infrastructure.security.SecretTokens;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Patron self-service on the side of the librarian (FR-8): turning it on, inviting a patron (an e-mail with a link, the
 * patron chooses a password), the state of the login of a patron and removing it. The login uses the e-mail address of
 * the patron at the time of the invitation.
 */
@Service
public class SelfServiceControl {

    private final LibraryRepository libraries;
    private final PatronRepository patrons;
    private final UserAccountRepository users;
    private final AccountTokenRepository accountTokens;
    private final SecretTokens tokens;
    private final PasswordEncoder passwords;
    private final AccountMails mails;
    private final LoginControl login;
    private final JdbcClient jdbc;
    private final Clock clock;

    public SelfServiceControl(LibraryRepository libraries, PatronRepository patrons, UserAccountRepository users,
            AccountTokenRepository accountTokens, SecretTokens tokens, PasswordEncoder passwords, AccountMails mails,
            LoginControl login, JdbcClient jdbc, Clock clock) {
        this.libraries = libraries;
        this.patrons = patrons;
        this.users = users;
        this.accountTokens = accountTokens;
        this.tokens = tokens;
        this.passwords = passwords;
        this.mails = mails;
        this.login = login;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public record Settings(boolean enabled) {
    }

    public Settings settings(CurrentUser user) {
        return new Settings(libraries.patronSelfService(user.libraryId()));
    }

    /** FR-8: off – patrons can no longer log in or use their account (their logins stay for a later "on"). */
    @Transactional
    public Settings setEnabled(CurrentUser user, boolean on) {
        libraries.setPatronSelfService(user.libraryId(), on);
        if (!on) {
            jdbc.sql("""
                    UPDATE user_session SET revoked_at = :now WHERE library_id = :lib AND role = 'PATRON'
                       AND revoked_at IS NULL
                    """).param("lib", user.libraryId()).param("now", java.sql.Timestamp.from(clock.instant())).update();
        }
        return settings(user);
    }

    /** NONE: not invited; INVITED: the link was sent, no password yet; ACTIVE: the patron can log in. */
    public record AccountState(String state, String email, Instant invitedAt, Instant lastLoginAt) {
    }

    @Transactional(readOnly = true)
    public AccountState state(CurrentUser user, UUID patronId) {
        requirePatron(user, patronId);
        return libraries.patronUser(user.libraryId(), patronId).flatMap(users::findById)
                .map(u -> new AccountState(u.isEmailVerified() ? "ACTIVE" : "INVITED", u.email(), lastInvitation(u.id()),
                        lastLogin(u.id())))
                .orElse(new AccountState("NONE", null, null, null));
    }

    /**
     * FR-8: sends the patron an invitation to the self-service (again, if the earlier one was not used).
     *
     * @param linkBase the address of PLMS for the link
     */
    @Transactional
    public AccountState invite(CurrentUser user, UUID patronId, String linkBase) {
        if (!libraries.patronSelfService(user.libraryId())) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, "Patron self-service is turned off.",
                    "Turn it on in the settings (Patron self-service) first.");
        }
        Patron p = requirePatron(user, patronId);
        if (PatronRules.isErased(p)) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, "The personal data of this patron was deleted.",
                    "Add the person as a new patron.");
        }
        if (p.data().email() == null) {
            throw new DomainException(ErrorCode.VALIDATION, p.data().name() + " has no e-mail address.",
                    "Enter the e-mail address of the patron first; the invitation is sent to it.");
        }
        Instant now = clock.instant();
        UserAccount account = libraries.patronUser(user.libraryId(), patronId).flatMap(users::findById).orElse(null);
        if (account != null && account.isEmailVerified()) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, p.data().name() + " already has a login.",
                    "The patron logs in with " + account.email() + "; “Forgot password” helps if the password is lost.");
        }
        if (account == null) {
            if (users.existsByEmail(p.data().email())) {
                throw new DomainException(ErrorCode.EMAIL_ALREADY_REGISTERED,
                        "The e-mail address " + p.data().email() + " already belongs to another PLMS account.",
                        "A login of a patron needs an address that is not used by another account.");
            }
            // no password yet: a random one that nobody knows, until the patron chooses one with the link
            account = UserAccount.register(p.data().name(), p.data().email(), passwords.encode(tokens.newToken()), now);
            users.insert(account);
            libraries.addPatronMember(user.libraryId(), account.id(), patronId);
        }
        String raw = tokens.newToken();
        accountTokens.insert(AccountToken.issue(account.id(), TokenPurpose.INVITE, tokens.hash(raw), now));
        String libraryName = libraries.findById(user.libraryId()).map(l -> l.name()).orElse("the library");
        mails.sendInvitation(account, libraryName, linkBase, raw);
        return state(user, patronId);
    }

    /** FR-8: the patron can no longer log in; the patron and the loans stay. */
    @Transactional
    public AccountState removeLogin(CurrentUser user, UUID patronId) {
        requirePatron(user, patronId);
        libraries.deletePatronLogins(user.libraryId(), patronId);
        return state(user, patronId);
    }

    // ------------------------------------------------------------------ the patron accepts

    /** What the invitation page shows before the password is chosen. */
    public record Invitation(String name, String email, String libraryName) {
    }

    @Transactional(readOnly = true)
    public Invitation invitation(String rawToken) {
        AccountToken token = requireToken(rawToken);
        UserAccount u = users.findById(token.userId()).orElseThrow(SelfServiceControl::invalidLink);
        UUID libraryId = libraries.patronMembership(u.id()).orElseThrow(SelfServiceControl::invalidLink).libraryId();
        return new Invitation(u.name(), u.email(),
                libraries.findById(libraryId).map(l -> l.name()).orElse("the library"));
    }

    /** FR-8: the patron chooses a password with the link of the invitation and is logged in on this device. */
    @Transactional
    public LoginResult accept(String rawToken, String password, DeviceInfo device) {
        AccountToken token = requireToken(rawToken);
        PasswordRules.check(password);
        Instant now = clock.instant();
        accountTokens.markUsed(token.markUsed(now));
        UserAccount u = users.findById(token.userId()).orElseThrow(SelfServiceControl::invalidLink)
                .withPasswordHash(passwords.encode(password)).withEmailVerified(now);
        users.update(u);
        return login.openSession(u, device);
    }

    private AccountToken requireToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw invalidLink();
        }
        AccountToken token = accountTokens.findByHash(TokenPurpose.INVITE, tokens.hash(rawToken))
                .orElseThrow(SelfServiceControl::invalidLink);
        Instant now = clock.instant();
        if (token.usedAt() != null) {
            throw new DomainException(ErrorCode.TOKEN_ALREADY_USED, "This invitation has already been used.",
                    "You can log in with your e-mail address and the password you chose.");
        }
        if (!now.isBefore(token.expiresAt())) {
            throw new DomainException(ErrorCode.TOKEN_EXPIRED, "This invitation has expired.",
                    "Ask the librarian to send a new invitation.");
        }
        return token;
    }

    private static DomainException invalidLink() {
        return new DomainException(ErrorCode.TOKEN_INVALID, "This invitation link is not valid.",
                "Open the link exactly as it is in the e-mail, or ask the librarian for a new invitation.");
    }

    private Patron requirePatron(CurrentUser user, UUID patronId) {
        return patrons.find(user.libraryId(), patronId).orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND,
                "The patron does not exist.", "Reload the patron list."));
    }

    private Instant lastInvitation(UUID userId) {
        return jdbc.sql("SELECT max(created_at) AS t FROM account_token WHERE user_id = :u AND purpose = 'INVITE'")
                .param("u", userId).query((rs, n) -> {
                    var t = rs.getTimestamp("t");
                    return t == null ? null : t.toInstant();
                }).list().stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }

    private Instant lastLogin(UUID userId) {
        return jdbc.sql("SELECT max(last_seen_at) AS t FROM user_session WHERE user_id = :u")
                .param("u", userId).query((rs, n) -> {
                    var t = rs.getTimestamp("t");
                    return t == null ? null : t.toInstant();
                }).list().stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }
}
