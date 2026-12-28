package com.coastline.plms.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import com.coastline.plms.TestcontainersConfiguration;
import com.coastline.plms.support.TestSupportConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/**
 * Step 16: the server serves the built client (one address for the browser and the Electron app, NFR-24, NFR-32) and
 * sends the security headers with every answer.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, TestSupportConfiguration.class })
class ProductionModeTest {

    static final Path CLIENT = client();

    static Path client() {
        try {
            Path dir = Files.createTempDirectory("plms-client");
            Files.writeString(dir.resolve("index.html"), "<!doctype html><title>PLMS</title><div id=\"root\"></div>");
            Files.createDirectories(dir.resolve("assets"));
            Files.writeString(dir.resolve("assets/index-abc123.js"), "console.log('plms')");
            Files.writeString(dir.resolve("sw.js"), "self.addEventListener('install', () => {})");
            return dir;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void clientDir(DynamicPropertyRegistry registry) {
        registry.add("plms.client-dir", CLIENT::toString);
    }

    @Autowired
    MockMvc mvc;

    @Test
    void theBuiltClientIsServed() throws Exception {
        // the start address is the page (MockMvc does not follow the forward a server container follows)
        mvc.perform(get("/")).andExpect(status().isOk()).andExpect(
                org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl("/index.html"));
        mvc.perform(get("/index.html")).andExpect(status().isOk()).andExpect(content().string(
                org.hamcrest.Matchers.containsString("<div id=\"root\">")));
        // an address of the application gets the page; the router of the client shows it
        mvc.perform(get("/catalog/123")).andExpect(status().isOk()).andExpect(content().string(
                org.hamcrest.Matchers.containsString("<title>PLMS</title>")));
        mvc.perform(get("/my/catalog")).andExpect(status().isOk());
        // files with a hash are cached long, the service worker never
        mvc.perform(get("/assets/index-abc123.js")).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("max-age=31536000")));
        mvc.perform(get("/sw.js")).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-cache")));
        // a missing file is missing; the API is never the page
        mvc.perform(get("/assets/missing.js")).andExpect(status().isNotFound());
        assertThat(mvc.perform(get("/api/unknown")).andReturn().getResponse().getContentAsString())
                .doesNotContain("<title>PLMS</title>");
    }

    @Test
    void theMessagesOfTheInputChecksAreEnglish() throws Exception { // NFR-4, on a computer with a Turkish locale
        var r = mvc.perform(com.coastline.plms.support.TestAccounts.json(
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/auth/register"),
                "{\"name\":\"\",\"email\":\"not-an-address\",\"password\":\"secret-123\"}")
                .header("Accept-Language", "tr-TR"))
                .andExpect(status().isBadRequest()).andReturn().getResponse();
        r.setCharacterEncoding("UTF-8");
        assertThat(r.getContentAsString()).contains("must not be blank").doesNotContain("boş olamaz");
    }

    @Test
    void securityHeaders() throws Exception {
        for (String path : new String[] { "/", "/api/system/health" }) {
            MvcResult r = mvc.perform(get(path)).andExpect(status().isOk()).andReturn();
            var h = r.getResponse();
            assertThat(h.getHeader("Content-Security-Policy")).as(path)
                    .contains("default-src 'self'").contains("script-src 'self'").contains("frame-ancestors 'none'")
                    // the service worker keeps the covers for offline use (FR-26)
                    .contains("connect-src 'self' https://books.google.com https://*.googleusercontent.com "
                            + "https://m.media-amazon.com;");
            assertThat(h.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
            assertThat(h.getHeader("X-Frame-Options")).isEqualTo("DENY");
            assertThat(h.getHeader("Referrer-Policy")).isEqualTo("same-origin");
            assertThat(h.getHeader("Permissions-Policy")).contains("camera=(self)");
        }
        // HSTS only over HTTPS
        assertThat(mvc.perform(get("/api/system/health").secure(true)).andReturn().getResponse()
                .getHeader("Strict-Transport-Security")).contains("max-age=");
    }
}
