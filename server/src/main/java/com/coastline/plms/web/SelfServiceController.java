package com.coastline.plms.web;

import java.util.UUID;

import com.coastline.plms.application.account.CurrentUser;
import com.coastline.plms.application.selfservice.PatronPortalControl;
import com.coastline.plms.application.selfservice.PatronPortalControl.Account;
import com.coastline.plms.application.selfservice.PatronPortalControl.CatalogPage;
import com.coastline.plms.application.selfservice.PatronPortalControl.ItemView;
import com.coastline.plms.application.selfservice.PatronPortalControl.ReservationView;
import com.coastline.plms.application.selfservice.SelfServiceControl;
import com.coastline.plms.application.selfservice.SelfServiceControl.AccountState;
import com.coastline.plms.application.selfservice.SelfServiceControl.Settings;
import com.coastline.plms.domain.catalog.MediaKind;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Patron self-service (FR-8): the settings and invitations of the librarian ({@code /api/self-service}, librarian
 * only) and the account of the patron ({@code /api/patron}, patrons only – SecurityConfig).
 */
@RestController
public class SelfServiceController {

    private final SelfServiceControl selfService;
    private final PatronPortalControl portal;
    private final PublicUrlResolver urls;

    public SelfServiceController(SelfServiceControl selfService, PatronPortalControl portal, PublicUrlResolver urls) {
        this.selfService = selfService;
        this.portal = portal;
        this.urls = urls;
    }

    // ------------------------------------------------------------------ librarian

    @GetMapping("/api/self-service")
    public Settings settings(@AuthenticationPrincipal CurrentUser user) {
        return selfService.settings(user);
    }

    @PutMapping("/api/self-service")
    public Settings change(@AuthenticationPrincipal CurrentUser user, @RequestBody Settings s) {
        return selfService.setEnabled(user, s.enabled());
    }

    @GetMapping("/api/self-service/patrons/{patronId}")
    public AccountState state(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID patronId) {
        return selfService.state(user, patronId);
    }

    @PostMapping("/api/self-service/patrons/{patronId}/invite")
    public AccountState invite(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID patronId,
            HttpServletRequest request) {
        return selfService.invite(user, patronId, urls.linkBase(request));
    }

    @DeleteMapping("/api/self-service/patrons/{patronId}")
    public AccountState removeLogin(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID patronId) {
        return selfService.removeLogin(user, patronId);
    }

    // ------------------------------------------------------------------ patron (UC-20, UC-6, UC-10, UC-11)

    @GetMapping("/api/patron/account")
    public Account account(@AuthenticationPrincipal CurrentUser user) {
        return portal.account(user);
    }

    @PostMapping("/api/patron/loans/{loanId}/renew")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void renew(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID loanId) {
        portal.renew(user, loanId);
    }

    @GetMapping("/api/patron/catalog")
    public CatalogPage catalog(@AuthenticationPrincipal CurrentUser user, @RequestParam(required = false) String q,
            @RequestParam(required = false) MediaKind kind,
            @RequestParam(required = false, defaultValue = "false") boolean available) {
        return portal.search(user, q, kind, available);
    }

    @GetMapping("/api/patron/catalog/{itemId}")
    public ItemView item(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID itemId) {
        return portal.item(user, itemId);
    }

    public record ReserveRequest(UUID mediaItemId) {
    }

    @PostMapping("/api/patron/reservations")
    public ReservationView reserve(@AuthenticationPrincipal CurrentUser user, @RequestBody ReserveRequest r) {
        return portal.reserve(user, r.mediaItemId());
    }

    @PostMapping("/api/patron/reservations/{id}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@AuthenticationPrincipal CurrentUser user, @PathVariable UUID id) {
        portal.cancelReservation(user, id);
    }
}
