package com.coastline.plms.web;

import java.util.UUID;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.library.LibraryControl;
import com.coastline.plms.application.library.LibraryControl.LibraryOverview;
import com.coastline.plms.domain.library.LibraryPolicy;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The library of the logged-in user and its policy. */
@RestController
@RequestMapping("/api/library")
public class LibraryController {

    private final LibraryControl library;

    public LibraryController(LibraryControl library) {
        this.library = library;
    }

    public record LibraryResponse(UUID id, String name, LibraryPolicy policy) {
    }

    @GetMapping
    public LibraryResponse get(@AuthenticationPrincipal CurrentUser user) {
        LibraryOverview o = library.overview(user.libraryId());
        return new LibraryResponse(o.library().id(), o.library().name(), o.policy());
    }
}
