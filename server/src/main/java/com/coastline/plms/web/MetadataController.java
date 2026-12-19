package com.coastline.plms.web;

import java.util.List;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.metadata.MetadataLookupControl;
import com.coastline.plms.application.metadata.MetadataLookupControl.KeysOverview;
import com.coastline.plms.application.metadata.MetadataLookupControl.SavedKey;
import com.coastline.plms.application.metadata.MetadataResult;
import com.coastline.plms.domain.catalog.MetadataSource;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** UC-4 Retrieve Online Metadata (FR-21 – FR-25) and the API keys of the services (NFR-20). Online only. */
@RestController
@RequestMapping("/api/metadata")
public class MetadataController {

    private final MetadataLookupControl lookup;

    public MetadataController(MetadataLookupControl lookup) {
        this.lookup = lookup;
    }

    public record LookupResponse(List<MetadataResult> results) {
    }

    @GetMapping("/book")
    public LookupResponse book(@AuthenticationPrincipal CurrentUser user,
            @RequestParam(required = false) String isbn, @RequestParam(required = false) String title,
            @RequestParam(required = false) String author) {
        return new LookupResponse(lookup.lookupBook(user.libraryId(), isbn, title, author));
    }

    @GetMapping("/dvd")
    public LookupResponse dvd(@AuthenticationPrincipal CurrentUser user, @RequestParam String title,
            @RequestParam(required = false) Integer year) {
        return new LookupResponse(lookup.lookupDvd(user.libraryId(), title, year));
    }

    @GetMapping("/keys")
    public KeysOverview keys(@AuthenticationPrincipal CurrentUser user) {
        return lookup.keys(user.libraryId());
    }

    public record KeyRequest(String key) {
    }

    @PutMapping("/keys/{service}")
    public SavedKey saveKey(@AuthenticationPrincipal CurrentUser user, @PathVariable String service,
            @RequestBody KeyRequest body) {
        return lookup.saveKey(user.libraryId(), source(service), body.key());
    }

    @DeleteMapping("/keys/{service}")
    public SavedKey removeKey(@AuthenticationPrincipal CurrentUser user, @PathVariable String service) {
        return lookup.saveKey(user.libraryId(), source(service), null);
    }

    private static MetadataSource source(String service) {
        return switch (service) {
            case "omdb" -> MetadataSource.OMDB;
            case "google-books" -> MetadataSource.GOOGLE_BOOKS;
            default -> throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND);
        };
    }
}
