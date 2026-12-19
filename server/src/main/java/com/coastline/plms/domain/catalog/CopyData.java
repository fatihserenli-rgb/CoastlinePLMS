package com.coastline.plms.domain.catalog;

import java.time.LocalDate;

/** The data of a copy that the librarian enters (FR-12). */
public record CopyData(String shelfLocation, Condition condition, LocalDate acquisitionDate) {
}
