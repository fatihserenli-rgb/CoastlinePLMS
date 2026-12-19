package com.coastline.plms.web;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Production mode (step 16): the server also serves the built client ({@code plms.client-dir}, environment variable
 * {@code PLMS_CLIENT_DIR}, e.g. client/dist), so that the application, the API and the Electron app use one address
 * (NFR-24, NFR-32). Addresses of the application (e.g. /catalog/…) get index.html; the router of the client shows the
 * page. The files with a hash in their name are cached for a year, index.html and the service worker never.
 * In development the client is served by Vite (port 5173) and this is not used.
 */
@Configuration
public class ClientFiles implements WebMvcConfigurer {

    private final String clientDir;

    public ClientFiles(@Value("${plms.client-dir:}") String clientDir) {
        this.clientDir = clientDir;
    }

    /** The start address itself (the resource handler does not answer an empty path). */
    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        if (clientDir != null && !clientDir.isBlank()) {
            registry.addViewController("/").setViewName("forward:/index.html");
        }
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        if (clientDir == null || clientDir.isBlank()) {
            return;
        }
        String location = Path.of(clientDir).toAbsolutePath().normalize().toUri().toString();
        registry.addResourceHandler("/assets/**")
                .addResourceLocations(location + "assets/")
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable());
        registry.addResourceHandler("/**")
                .addResourceLocations(location)
                .setCacheControl(CacheControl.noCache())
                .resourceChain(false)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String resourcePath, Resource base) throws IOException {
                        Resource found = super.getResource(resourcePath, base);
                        if (found != null) {
                            return found;
                        }
                        // the API never gets the page; files with an extension are really missing
                        if (resourcePath.startsWith("api/") || resourcePath.contains(".")) {
                            return null;
                        }
                        Resource index = new FileSystemResource(Path.of(clientDir, "index.html"));
                        return index.exists() ? index : null;
                    }
                });
    }
}
