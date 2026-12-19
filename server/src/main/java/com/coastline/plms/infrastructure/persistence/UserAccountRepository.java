package com.coastline.plms.infrastructure.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

import com.coastline.plms.domain.account.EmailAddress;
import com.coastline.plms.domain.account.UserAccount;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Stores {@link UserAccount}s in the table user_account (JDBC, NFR-15). */
@Repository
public class UserAccountRepository {

    private final JdbcClient jdbc;

    public UserAccountRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<UserAccount> findByEmail(String email) {
        return jdbc.sql("SELECT * FROM user_account WHERE lower(email) = :email")
                .param("email", EmailAddress.normalize(email))
                .query(UserAccountRepository::map)
                .optional();
    }

    /** NFR-26: the account is deleted (its sessions and tokens with it). */
    public void delete(UUID id) {
        jdbc.sql("DELETE FROM user_account WHERE id = :id").param("id", id).update();
    }

    public Optional<UserAccount> findById(UUID id) {
        return jdbc.sql("SELECT * FROM user_account WHERE id = :id").param("id", id).query(UserAccountRepository::map)
                .optional();
    }

    public boolean existsByEmail(String email) {
        return findByEmail(email).isPresent();
    }

    public void insert(UserAccount u) {
        jdbc.sql("""
                INSERT INTO user_account (id, name, email, password_hash, email_verified_at, failed_login_count,
                                          login_blocked_until, created_at)
                VALUES (:id, :name, :email, :hash, :verified, :failed, :blocked, :created)
                """)
                .param("id", u.id())
                .param("name", u.name())
                .param("email", u.email())
                .param("hash", u.passwordHash())
                .param("verified", Jdbc.ts(u.emailVerifiedAt()))
                .param("failed", u.failedLoginCount())
                .param("blocked", Jdbc.ts(u.loginBlockedUntil()))
                .param("created", Jdbc.ts(u.createdAt()))
                .update();
    }

    public void update(UserAccount u) {
        jdbc.sql("""
                UPDATE user_account
                   SET name = :name, password_hash = :hash, email_verified_at = :verified,
                       failed_login_count = :failed, login_blocked_until = :blocked
                 WHERE id = :id
                """)
                .param("id", u.id())
                .param("name", u.name())
                .param("hash", u.passwordHash())
                .param("verified", Jdbc.ts(u.emailVerifiedAt()))
                .param("failed", u.failedLoginCount())
                .param("blocked", Jdbc.ts(u.loginBlockedUntil()))
                .update();
    }

    private static UserAccount map(ResultSet rs, int row) throws SQLException {
        return new UserAccount(
                rs.getObject("id", UUID.class),
                rs.getString("name"),
                rs.getString("email"),
                rs.getString("password_hash"),
                Jdbc.instant(rs, "email_verified_at"),
                rs.getInt("failed_login_count"),
                Jdbc.instant(rs, "login_blocked_until"),
                Jdbc.instant(rs, "created_at"));
    }
}
