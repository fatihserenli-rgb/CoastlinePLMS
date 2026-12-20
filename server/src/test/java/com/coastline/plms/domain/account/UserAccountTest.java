package com.coastline.plms.domain.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import org.junit.jupiter.api.Test;

class UserAccountTest {

    private final Instant now = Instant.parse("2026-11-01T10:00:00Z");

    @Test
    void registrationNormalisesTheEmailAddress() {
        UserAccount u = UserAccount.register("  Ayşe Yılmaz ", "  Ayse@Example.COM ", "hash", now);
        assertThat(u.email()).isEqualTo("ayse@example.com");
        assertThat(u.name()).isEqualTo("Ayşe Yılmaz");
        assertThat(u.isEmailVerified()).isFalse();
    }

    @Test
    void threeWrongPasswordsInARowBlockLoginFor60Seconds() {
        UserAccount u = UserAccount.register("Ayşe", "a@b.c", "hash", now);
        u = u.withFailedLogin(now);
        u = u.withFailedLogin(now);
        assertThat(u.isLoginBlocked(now)).isFalse();
        u = u.withFailedLogin(now);
        assertThat(u.isLoginBlocked(now)).isTrue();
        assertThat(u.secondsUntilUnblocked(now)).isEqualTo(60);
        assertThat(u.isLoginBlocked(now.plusSeconds(59))).isTrue();
        assertThat(u.isLoginBlocked(now.plusSeconds(60))).isFalse();
    }

    @Test
    void aSuccessfulLoginResetsTheCounter() {
        UserAccount u = UserAccount.register("Ayşe", "a@b.c", "hash", now);
        u = u.withFailedLogin(now).withFailedLogin(now).withSuccessfulLogin();
        u = u.withFailedLogin(now).withFailedLogin(now);
        assertThat(u.isLoginBlocked(now)).isFalse();
    }

    @Test
    void passwordsNeedAtLeastEightCharacters() {
        PasswordRules.check("12345678");
        assertThatThrownBy(() -> PasswordRules.check("1234567"))
                .isInstanceOfSatisfying(DomainException.class,
                        e -> assertThat(e.code()).isEqualTo(ErrorCode.PASSWORD_TOO_SHORT));
    }

    @Test
    void resetLinksAreSingleUseAndValidFor30Minutes() {
        AccountToken t = AccountToken.issue(java.util.UUID.randomUUID(), TokenPurpose.RESET_PASSWORD, "h", now);
        t.checkUsable(now.plus(Duration.ofMinutes(29)));
        assertThatThrownBy(() -> t.checkUsable(now.plus(Duration.ofMinutes(30))))
                .isInstanceOfSatisfying(DomainException.class,
                        e -> assertThat(e.code()).isEqualTo(ErrorCode.TOKEN_EXPIRED));
        AccountToken used = t.markUsed(now);
        assertThatThrownBy(() -> used.checkUsable(now))
                .isInstanceOfSatisfying(DomainException.class,
                        e -> assertThat(e.code()).isEqualTo(ErrorCode.TOKEN_ALREADY_USED));
    }
}
