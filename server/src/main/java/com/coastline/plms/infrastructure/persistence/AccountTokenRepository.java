package com.coastline.plms.infrastructure.persistence;

import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.account.AccountToken;
import com.coastline.plms.domain.account.TokenPurpose;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores the single-use links sent by e-mail (table account_token). */
@Repository
public class AccountTokenRepository {

    private final JdbcClient jdbc;

    public AccountTokenRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void insert(AccountToken t) {
        jdbc.sql("""
                INSERT INTO account_token (id, user_id, purpose, token_hash, created_at, expires_at, used_at)
                VALUES (:id, :user, :purpose, :hash, :created, :expires, NULL)
                """)
                .param("id", t.id())
                .param("user", t.userId())
                .param("purpose", t.purpose().name())
                .param("hash", t.tokenHash())
                .param("created", Jdbc.ts(t.createdAt()))
                .param("expires", Jdbc.ts(t.expiresAt()))
                .update();
    }

    public Optional<AccountToken> findByHash(TokenPurpose purpose, String hash) {
        return jdbc.sql("SELECT * FROM account_token WHERE token_hash = :hash AND purpose = :purpose")
                .param("hash", hash)
                .param("purpose", purpose.name())
                .query((rs, n) -> new AccountToken(
                        rs.getObject("id", UUID.class),
                        rs.getObject("user_id", UUID.class),
                        TokenPurpose.valueOf(rs.getString("purpose")),
                        rs.getString("token_hash"),
                        Jdbc.instant(rs, "created_at"),
                        Jdbc.instant(rs, "expires_at"),
                        Jdbc.instant(rs, "used_at")))
                .optional();
    }

    public void markUsed(AccountToken t) {
        jdbc.sql("UPDATE account_token SET used_at = :used WHERE id = :id")
                .param("id", t.id())
                .param("used", Jdbc.ts(t.usedAt()))
                .update();
    }
}
