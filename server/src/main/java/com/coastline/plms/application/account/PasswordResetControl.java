package com.coastline.plms.application.account;

import java.time.Clock;
import java.time.Instant;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.account.AccountToken;
import com.coastline.plms.domain.account.PasswordRules;
import com.coastline.plms.domain.account.TokenPurpose;
import com.coastline.plms.domain.account.UserAccount;
import com.coastline.plms.infrastructure.persistence.AccountTokenRepository;
import com.coastline.plms.infrastructure.persistence.UserAccountRepository;
import com.coastline.plms.infrastructure.persistence.UserSessionRepository;
import com.coastline.plms.infrastructure.security.SecretTokens;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Control object PasswordResetControl of the analysis model: UC-22 Reset Password (FR-71). */
@Service
public class PasswordResetControl {

    private final UserAccountRepository users;
    private final AccountTokenRepository accountTokens;
    private final UserSessionRepository sessions;
    private final AccountMails mails;
    private final PasswordEncoder passwords;
    private final SecretTokens tokens;
    private final Clock clock;

    public PasswordResetControl(UserAccountRepository users, AccountTokenRepository accountTokens,
            UserSessionRepository sessions, AccountMails mails, PasswordEncoder passwords, SecretTokens tokens,
            Clock clock) {
        this.users = users;
        this.accountTokens = accountTokens;
        this.sessions = sessions;
        this.mails = mails;
        this.passwords = passwords;
        this.tokens = tokens;
        this.clock = clock;
    }

    /**
     * Sends a single-use reset link valid for 30 minutes. For an unknown address nothing is sent, but the caller
     * gets the same answer, so that registered addresses cannot be discovered (UC-22, 1a).
     */
    @Transactional
    public void requestReset(String email, String linkBase) {
        users.findByEmail(email).ifPresent(user -> {
            String raw = tokens.newToken();
            accountTokens.insert(AccountToken.issue(user.id(), TokenPurpose.RESET_PASSWORD, tokens.hash(raw),
                    clock.instant()));
            mails.sendPasswordReset(user, linkBase, raw);
        });
    }

    /**
     * Replaces the password with the link (UC-22 steps 3–4). All sessions of the account are ended. Opening the
     * link also proves that the user owns the e-mail address, so the address counts as confirmed.
     */
    @Transactional
    public void resetPassword(String rawToken, String newPassword) {
        PasswordRules.check(newPassword);
        Instant now = clock.instant();
        AccountToken token = accountTokens.findByHash(TokenPurpose.RESET_PASSWORD, tokens.hash(rawToken))
                .orElseThrow(() -> new DomainException(ErrorCode.TOKEN_INVALID, "This password reset link is not valid.",
                        "Request a new password reset link."));
        token.checkUsable(now);
        accountTokens.markUsed(token.markUsed(now));
        UserAccount user = users.findById(token.userId()).orElseThrow();
        users.update(user.withPasswordHash(passwords.encode(newPassword)).withEmailVerified(now));
        sessions.revokeAllOfUser(user.id(), null, now);
    }
}
