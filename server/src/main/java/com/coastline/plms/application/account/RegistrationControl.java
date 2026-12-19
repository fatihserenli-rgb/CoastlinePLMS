package com.coastline.plms.application.account;

import java.time.Clock;
import java.time.Instant;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.account.AccountToken;
import com.coastline.plms.domain.account.PasswordRules;
import com.coastline.plms.domain.account.TokenPurpose;
import com.coastline.plms.domain.account.UserAccount;
import com.coastline.plms.domain.library.Library;
import com.coastline.plms.domain.library.LibraryPolicy;
import com.coastline.plms.infrastructure.persistence.AccountTokenRepository;
import com.coastline.plms.infrastructure.persistence.LibraryRepository;
import com.coastline.plms.infrastructure.persistence.SyncRepository;
import com.coastline.plms.infrastructure.persistence.UserAccountRepository;
import com.coastline.plms.infrastructure.security.SecretTokens;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Control object RegistrationControl of the analysis model: UC-21 Register Account (FR-70). */
@Service
public class RegistrationControl {

    private final UserAccountRepository users;
    private final LibraryRepository libraries;
    private final AccountTokenRepository accountTokens;
    private final LoginControl login;
    private final AccountMails mails;
    private final PasswordEncoder passwords;
    private final SecretTokens tokens;
    private final SyncRepository sync;
    private final Clock clock;

    public RegistrationControl(UserAccountRepository users, LibraryRepository libraries,
            AccountTokenRepository accountTokens, LoginControl login, AccountMails mails, PasswordEncoder passwords,
            SecretTokens tokens, SyncRepository sync, Clock clock) {
        this.users = users;
        this.libraries = libraries;
        this.accountTokens = accountTokens;
        this.login = login;
        this.mails = mails;
        this.passwords = passwords;
        this.tokens = tokens;
        this.sync = sync;
        this.clock = clock;
    }

    /**
     * Creates a librarian account with an empty library and the default library policy, and sends the
     * verification e-mail (FR-70, UC-21 steps 3–4).
     */
    @Transactional
    public void register(String name, String email, String password, String linkBase) {
        PasswordRules.check(password);
        if (users.existsByEmail(email)) {
            throw new DomainException(ErrorCode.EMAIL_ALREADY_REGISTERED,
                    "An account with this e-mail address already exists.",
                    "Log in, or use “Forgot password” if you do not remember the password.");
        }
        Instant now = clock.instant();
        UserAccount user = UserAccount.register(name, email, passwords.encode(password), now);
        users.insert(user);
        Library library = Library.createFor(user.name(), now);
        libraries.insert(library, LibraryPolicy.defaults(), sync.nextVersion());
        libraries.addMember(library.id(), user.id(), "LIBRARIAN");
        sendVerification(user, linkBase);
    }

    /** Sends the verification e-mail again. Says nothing about whether the address is registered. */
    @Transactional
    public void resendVerification(String email, String linkBase) {
        users.findByEmail(email).filter(u -> !u.isEmailVerified()).ifPresent(u -> sendVerification(u, linkBase));
    }

    /** Confirms the e-mail address with the link and logs the user in on this device (UC-21 step 5). */
    @Transactional
    public LoginResult verifyEmail(String rawToken, DeviceInfo device) {
        Instant now = clock.instant();
        AccountToken token = accountTokens.findByHash(TokenPurpose.VERIFY_EMAIL, tokens.hash(rawToken))
                .orElseThrow(() -> new DomainException(ErrorCode.TOKEN_INVALID, "This confirmation link is not valid.",
                        "Open the link exactly as it is in the e-mail, or log in and request a new e-mail."));
        token.checkUsable(now);
        accountTokens.markUsed(token.markUsed(now));
        UserAccount user = users.findById(token.userId()).orElseThrow().withEmailVerified(now);
        users.update(user);
        return login.openSession(user, device);
    }

    private void sendVerification(UserAccount user, String linkBase) {
        String raw = tokens.newToken();
        accountTokens.insert(AccountToken.issue(user.id(), TokenPurpose.VERIFY_EMAIL, tokens.hash(raw),
                clock.instant()));
        mails.sendVerification(user, linkBase, raw);
    }
}
