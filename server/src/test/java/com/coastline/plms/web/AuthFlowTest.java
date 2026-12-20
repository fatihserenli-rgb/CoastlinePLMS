package com.coastline.plms.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.support.TestSupportConfiguration;
import com.coastline.plms.support.TestSupportConfiguration.MutableClock;
import com.coastline.plms.support.TestSupportConfiguration.RecordingMailGateway;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * Module M1 against a real PostgreSQL database: UC-1 Log In, UC-21 Register Account, UC-22 Reset Password.
 * Every test uses its own e-mail address.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class AuthFlowTest {

    private static final String PASSWORD = "secret-123";

    @Autowired
    MockMvc mvc;
    @Autowired
    RecordingMailGateway mails;
    @Autowired
    MutableClock clock;
    @Autowired
    JdbcClient jdbc;

    // ---------------------------------------------------------------- UC-21 Register Account (FR-70)

    @Test
    void registrationCreatesAnAccountWithEmptyLibraryAndSendsAVerificationEmail() throws Exception {
        String email = newEmail();
        register("Ayşe Yılmaz", email, PASSWORD).andExpect(status().isCreated());

        assertThat(mails.to(email)).hasSize(1);
        assertThat(mails.to(email).get(0).subject()).isEqualTo("Confirm your PLMS account");
        assertThat(mails.lastToken(email, "/verify-email")).isPresent();

        Integer libraries = jdbc.sql("""
                SELECT count(*) FROM library_member m JOIN user_account u ON u.id = m.user_id
                 WHERE u.email = :e AND m.role = 'LIBRARIAN'""").param("e", email).query(Integer.class).single();
        assertThat(libraries).isEqualTo(1);
    }

    @Test
    void theEmailLinkPointsToTheAddressTheAppWasOpenedFrom() throws Exception {
        String email = newEmail();
        mvc.perform(json(post("/api/auth/register"), registerJson("Ayşe", email, PASSWORD))
                .header("Origin", "https://happy-cat.trycloudflare.com")).andExpect(status().isCreated());
        assertThat(mails.to(email).get(0).text()).contains("https://happy-cat.trycloudflare.com/verify-email?token=");

        String other = newEmail();
        mvc.perform(json(post("/api/auth/register"), registerJson("Ayşe", other, PASSWORD))
                .header("Origin", "https://evil.example.com")).andExpect(status().isCreated());
        assertThat(mails.to(other).get(0).text()).contains("http://localhost:5173/verify-email?token=");
    }

    @Test
    void anEmailAddressCanBeRegisteredOnlyOnce() throws Exception {
        String email = newEmail();
        register("Ayşe", email, PASSWORD).andExpect(status().isCreated());
        register("Other", email.toUpperCase(), PASSWORD)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_ALREADY_REGISTERED"))
                .andExpect(jsonPath("$.hint").isNotEmpty());
    }

    @Test
    void passwordsShorterThanEightCharactersAreRefused() throws Exception {
        register("Ayşe", newEmail(), "1234567")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("PASSWORD_TOO_SHORT"));
    }

    @Test
    void loginIsRefusedUntilTheEmailAddressIsConfirmed() throws Exception {
        String email = newEmail();
        register("Ayşe", email, PASSWORD);
        login(email, PASSWORD)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("EMAIL_NOT_VERIFIED"));

        // the confirmation e-mail can be requested again
        mvc.perform(json(post("/api/auth/resend-verification"), "{\"email\":\"" + email + "\"}"))
                .andExpect(status().isAccepted());
        assertThat(mails.to(email)).hasSize(2);
    }

    @Test
    void confirmingTheEmailLogsTheUserInWithTheDefaultPolicy() throws Exception {
        String email = newEmail();
        register("Ayşe Yılmaz", email, PASSWORD);
        Cookie session = verify(email);

        mvc.perform(get("/api/auth/me").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value(email))
                .andExpect(jsonPath("$.user.name").value("Ayşe Yılmaz"))
                .andExpect(jsonPath("$.library.name").value("Ayşe's library"));

        // default library policy (RAD scenario values)
        mvc.perform(get("/api/library").cookie(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.policy.loanPeriodDays").value(14))
                .andExpect(jsonPath("$.policy.gracePeriodDays").value(1))
                .andExpect(jsonPath("$.policy.dailyFineRate").value(2.0))
                .andExpect(jsonPath("$.policy.holdPeriodDays").value(3))
                .andExpect(jsonPath("$.policy.borrowingLimit").value(5));

        // the link works only once
        String token = mails.lastToken(email, "/verify-email").orElseThrow();
        mvc.perform(json(post("/api/auth/verify-email"), "{\"token\":\"" + token + "\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TOKEN_ALREADY_USED"));
    }

    @Test
    void theSessionCookieIsHttpOnlyAndSameSiteStrict() throws Exception {
        String email = newEmail();
        register("Ayşe", email, PASSWORD);
        verify(email);
        MvcResult r = login(email, PASSWORD).andExpect(status().isOk()).andReturn();
        String setCookie = r.getResponse().getHeader("Set-Cookie");
        assertThat(setCookie).contains("HttpOnly").contains("SameSite=Strict").contains("Path=/api");
    }

    // ---------------------------------------------------------------- UC-1 Log In (FR-1, FR-2, FR-3, FR-72)

    @Test
    void libraryDataNeedsALogin() throws Exception {
        mvc.perform(get("/api/library")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void wrongCredentialsGiveTheSameAnswerForUnknownAddresses() throws Exception {
        String email = verifiedAccount();
        login(email, "wrong-password").andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
        login(newEmail(), "wrong-password").andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    }

    @Test
    void threeWrongPasswordsBlockLoginFor60Seconds() throws Exception {
        String email = verifiedAccount();
        login(email, "wrong-1").andExpect(status().isUnauthorized());
        login(email, "wrong-2").andExpect(status().isUnauthorized());
        login(email, "wrong-3")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("LOGIN_BLOCKED"))
                .andExpect(jsonPath("$.details.retryAfterSeconds").value(60));

        // even the right password is refused while blocked
        clock.advance(Duration.ofSeconds(30));
        login(email, PASSWORD).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.details.retryAfterSeconds").value(30));

        clock.advance(Duration.ofSeconds(31));
        login(email, PASSWORD).andExpect(status().isOk());
    }

    @Test
    void logoutEndsTheSessionOnThisDeviceOnly() throws Exception {
        String email = verifiedAccount();
        Cookie laptop = cookie(login(email, PASSWORD).andReturn());
        Cookie phone = cookie(login(email, PASSWORD).andReturn());

        mvc.perform(json(post("/api/auth/logout"), "").cookie(laptop))
                .andExpect(status().isNoContent())
                .andExpect(header().string("Set-Cookie", org.hamcrest.Matchers.containsString("Max-Age=0")));

        mvc.perform(get("/api/auth/me").cookie(laptop)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/auth/me").cookie(phone)).andExpect(status().isOk());
    }

    @Test
    void changingThePasswordNeedsTheCurrentOneAndLogsOutOtherDevices() throws Exception {
        String email = verifiedAccount();
        Cookie laptop = cookie(login(email, PASSWORD).andReturn());
        Cookie phone = cookie(login(email, PASSWORD).andReturn());

        mvc.perform(json(post("/api/auth/change-password"),
                "{\"currentPassword\":\"wrong-pass\",\"newPassword\":\"new-secret-1\"}").cookie(laptop))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("WRONG_CURRENT_PASSWORD"));

        mvc.perform(json(post("/api/auth/change-password"),
                "{\"currentPassword\":\"" + PASSWORD + "\",\"newPassword\":\"new-secret-1\"}").cookie(laptop))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/auth/me").cookie(laptop)).andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").cookie(phone)).andExpect(status().isUnauthorized());
        login(email, PASSWORD).andExpect(status().isUnauthorized());
        login(email, "new-secret-1").andExpect(status().isOk());
    }

    @Test
    void changesNeedTheClientHeader() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"a@b.c\",\"password\":\"x\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    // ---------------------------------------------------------------- UC-22 Reset Password (FR-71)

    @Test
    void forgotPasswordGivesTheSameAnswerForRegisteredAndUnknownAddresses() throws Exception {
        String email = verifiedAccount();
        String known = mvc.perform(json(post("/api/auth/forgot-password"), "{\"email\":\"" + email + "\"}"))
                .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();
        String unknownEmail = newEmail();
        String unknown = mvc.perform(json(post("/api/auth/forgot-password"), "{\"email\":\"" + unknownEmail + "\"}"))
                .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();

        assertThat(known).isEqualTo(unknown);
        assertThat(mails.lastToken(email, "/reset-password")).isPresent();
        assertThat(mails.to(unknownEmail)).isEmpty();
    }

    @Test
    void theResetLinkSetsANewPasswordOnceAndEndsAllSessions() throws Exception {
        String email = verifiedAccount();
        Cookie session = cookie(login(email, PASSWORD).andReturn());
        mvc.perform(json(post("/api/auth/forgot-password"), "{\"email\":\"" + email + "\"}"));
        String token = mails.lastToken(email, "/reset-password").orElseThrow();

        resetPassword(token, "brand-new-pass").andExpect(status().isNoContent());
        login(email, "brand-new-pass").andExpect(status().isOk());
        login(email, PASSWORD).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isUnauthorized());

        resetPassword(token, "another-pass-1")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TOKEN_ALREADY_USED"));
    }

    @Test
    void theResetLinkExpiresAfter30Minutes() throws Exception {
        String email = verifiedAccount();
        mvc.perform(json(post("/api/auth/forgot-password"), "{\"email\":\"" + email + "\"}"));
        String token = mails.lastToken(email, "/reset-password").orElseThrow();

        clock.advance(Duration.ofMinutes(31));
        resetPassword(token, "brand-new-pass")
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("TOKEN_EXPIRED"))
                .andExpect(jsonPath("$.hint").value("Request a new password reset link."));
    }

    // ---------------------------------------------------------------- helpers

    private static String newEmail() {
        return "user-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    private static String registerJson(String name, String email, String password) {
        return "{\"name\":\"" + name + "\",\"email\":\"" + email + "\",\"password\":\"" + password + "\"}";
    }

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder b, String body) {
        return b.contentType(MediaType.APPLICATION_JSON).header("X-PLMS-Client", "test").content(body);
    }

    private ResultActions register(String name, String email, String password) throws Exception {
        return mvc.perform(json(post("/api/auth/register"), registerJson(name, email, password)));
    }

    private ResultActions login(String email, String password) throws Exception {
        return mvc.perform(json(post("/api/auth/login"), "{\"email\":\"" + email + "\",\"password\":\"" + password
                + "\",\"deviceName\":\"Test browser\",\"platform\":\"Test\"}"));
    }

    private ResultActions resetPassword(String token, String newPassword) throws Exception {
        return mvc.perform(json(post("/api/auth/reset-password"),
                "{\"token\":\"" + token + "\",\"newPassword\":\"" + newPassword + "\"}"));
    }

    private Cookie verify(String email) throws Exception {
        String token = mails.lastToken(email, "/verify-email").orElseThrow();
        MvcResult r = mvc.perform(json(post("/api/auth/verify-email"), "{\"token\":\"" + token + "\"}"))
                .andExpect(status().isOk()).andReturn();
        return cookie(r);
    }

    private String verifiedAccount() throws Exception {
        String email = newEmail();
        register("Ayşe", email, PASSWORD).andExpect(status().isCreated());
        verify(email);
        return email;
    }

    private static Cookie cookie(MvcResult r) {
        String header = r.getResponse().getHeader("Set-Cookie");
        Matcher m = Pattern.compile("plms_session=([^;]*)").matcher(header == null ? "" : header);
        assertThat(m.find()).as("session cookie in " + header).isTrue();
        return new Cookie("plms_session", m.group(1));
    }
}
