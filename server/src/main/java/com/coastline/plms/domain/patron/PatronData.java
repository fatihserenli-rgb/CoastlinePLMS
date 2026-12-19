package com.coastline.plms.domain.patron;

/** The details of a patron that the librarian enters (FR-4, FR-5). */
public record PatronData(String name, String email, String phone) {
}
