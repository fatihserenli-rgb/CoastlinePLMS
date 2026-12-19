package com.coastline.plms.application.account;

/** Result of a successful login: the secret for the session cookie and the logged-in user. */
public record LoginResult(String sessionToken, CurrentUser user) {
}
