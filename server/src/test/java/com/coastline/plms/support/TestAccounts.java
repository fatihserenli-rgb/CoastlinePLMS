package com.coastline.plms.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.coastline.plms.support.TestSupportConfiguration.RecordingMailGateway;
import jakarta.servlet.http.Cookie;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Creates confirmed, logged-in accounts for integration tests. */
public final class TestAccounts {

    public static final String PASSWORD = "secret-123";

    private TestAccounts() {
    }

    public static String newEmail() {
        return "user-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    /** Adds the JSON body and the header that every change needs. */
    public static MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder b, String body) {
        return b.contentType(MediaType.APPLICATION_JSON).header("X-PLMS-Client", "test").content(body);
    }

    /** Registers and confirms a new account; returns the session cookie of the first device. */
    public static Cookie newLibrarian(MockMvc mvc, RecordingMailGateway mails, String email) throws Exception {
        mvc.perform(json(post("/api/auth/register"),
                "{\"name\":\"Ayşe\",\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isCreated());
        String token = mails.lastToken(email, "/verify-email").orElseThrow();
        return cookie(mvc.perform(json(post("/api/auth/verify-email"), "{\"token\":\"" + token + "\"}"))
                .andExpect(status().isOk()).andReturn());
    }

    /** Logs in once more, as a second device of the same account. */
    public static Cookie login(MockMvc mvc, String email) throws Exception {
        return cookie(mvc.perform(json(post("/api/auth/login"),
                "{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isOk()).andReturn());
    }

    public static Cookie cookie(MvcResult r) {
        String header = r.getResponse().getHeader("Set-Cookie");
        Matcher m = Pattern.compile("plms_session=([^;]*)").matcher(header == null ? "" : header);
        assertThat(m.find()).as("session cookie in " + header).isTrue();
        return new Cookie("plms_session", m.group(1));
    }
}
