package com.coastline.plms.application.patron;

import java.util.UUID;

import com.coastline.plms.domain.patron.OpenObligations;

/**
 * Tells what a patron still owes (FR-7). The lending module (step 7) contributes the active loans, the fine module
 * (step 8) the unpaid fines; PatronControl asks all of them, so it does not depend on those modules.
 */
public interface ObligationSource {

    OpenObligations obligationsOf(UUID libraryId, UUID patronId);
}
