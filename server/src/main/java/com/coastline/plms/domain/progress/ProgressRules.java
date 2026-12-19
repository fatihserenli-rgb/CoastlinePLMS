package com.coastline.plms.domain.progress;

import java.time.LocalDate;

import com.coastline.plms.domain.DomainException;
import com.coastline.plms.domain.ErrorCode;
import com.coastline.plms.domain.catalog.MediaKind;

/**
 * The rules of progress tracking (UC-15): what a session counts, when the item is completed and which milestone it
 * passes (FR-59 – FR-63, FR-75). The device has the same rules (client/src/progress/progressRules.ts); both are tested
 * against rules/progress-rules.json.
 */
public final class ProgressRules {

    public static final int MAX_DURATION_MINUTES = 1440;
    public static final int MAX_SECTIONS = 100;
    public static final int MAX_REVIEW = 2000;
    /** FR-75: the milestones in per cent; 100 = Completed */
    static final int[] MILESTONES = {25, 50, 75};

    private ProgressRules() {
    }

    /**
     * What a session changes.
     *
     * @param counted the pages or minutes counted (FR-62: at most the rest up to the total)
     * @param capped whether more was entered than was left – the librarian is told (FR-62)
     * @param milestone 25, 50 or 75 when the session passed it (the highest one), 100 when it completed the item, or
     *        null (FR-75)
     */
    public record Logged(int counted, int position, ProgressStatus status, boolean capped, Integer milestone) {
    }

    /** The total of an item: the page count of a book, the runtime of a DVD (null if not entered). */
    public static Integer totalOf(MediaKind kind, Integer pageCount, Integer runtimeMinutes) {
        return kind == MediaKind.BOOK ? pageCount : runtimeMinutes;
    }

    /**
     * FR-59, FR-60, FR-62, FR-63: a session of {@code amount} pages (book) or minutes (DVD) at the current position.
     *
     * @throws DomainException when the session cannot be recorded (NFR-2: cause and next step)
     */
    public static Logged log(MediaKind kind, Integer total, int position, ProgressStatus status, Integer amount,
            Integer durationMinutes, String sections, LocalDate date, LocalDate today) {
        boolean book = kind == MediaKind.BOOK;
        if (status == ProgressStatus.COMPLETED) {
            throw new DomainException(ErrorCode.NOT_ALLOWED, "This item is completed.",
                    "Restart it to read or watch it again.");
        }
        if (total == null || total < 1) {
            throw book
                    ? new DomainException(ErrorCode.VALIDATION, "The book has no page count.",
                            "Enter the number of pages first; the progress is counted against it.")
                    : new DomainException(ErrorCode.VALIDATION, "The DVD has no runtime.",
                            "Enter the runtime in minutes first; the progress is counted against it.");
        }
        if (amount == null || amount < 1) {
            throw book
                    ? new DomainException(ErrorCode.VALIDATION, "The number of pages read must be at least 1.",
                            "Enter how many pages you read in this session.")
                    : new DomainException(ErrorCode.VALIDATION, "The number of minutes watched must be at least 1.",
                            "Enter how many minutes you watched in this session.");
        }
        if (durationMinutes != null && (durationMinutes < 1 || durationMinutes > MAX_DURATION_MINUTES)) {
            throw new DomainException(ErrorCode.VALIDATION,
                    "The duration must be between 1 and " + MAX_DURATION_MINUTES + " minutes.",
                    "Enter the length of the session in minutes, or leave it empty.");
        }
        String clean = cleanSections(sections);
        if (clean != null && clean.length() > MAX_SECTIONS) {
            throw new DomainException(ErrorCode.VALIDATION,
                    "The " + (book ? "chapters" : "scenes") + " can have at most " + MAX_SECTIONS + " characters.",
                    "Shorten the text.");
        }
        if (date != null && today != null && date.isAfter(today)) {
            throw new DomainException(ErrorCode.VALIDATION, "The date of a session cannot be in the future.",
                    "Choose today or an earlier day.");
        }
        int before = Math.min(Math.max(position, 0), total);
        int counted = Math.min(amount, total - before);
        int after = before + counted;
        boolean completed = after >= total;
        return new Logged(counted, after, completed ? ProgressStatus.COMPLETED : ProgressStatus.IN_PROGRESS,
                amount > total - before, milestone(before, after, total));
    }

    /** FR-75: the highest milestone passed from {@code before} to {@code after}; 100 when the total is reached. */
    public static Integer milestone(int before, int after, int total) {
        if (total < 1 || after <= before) {
            return null;
        }
        if (after >= total) {
            return 100;
        }
        Integer passed = null;
        for (int m : MILESTONES) {
            // "passes": before it, and at or after it now (in whole pages: 100 · position ≥ m · total)
            if (100L * before < (long) m * total && 100L * after >= (long) m * total) {
                passed = m;
            }
        }
        return passed;
    }

    /** FR-61: the percentage completed, rounded down (497 of 662 → 75). */
    public static int percent(int position, int total) {
        return total < 1 ? 0 : (int) Math.min(100, 100L * Math.max(position, 0) / total);
    }

    public static String cleanSections(String sections) {
        if (sections == null || sections.isBlank()) {
            return null;
        }
        return sections.trim();
    }

    /** FR-63: the review of a completed item (empty: none). */
    public static String cleanReview(String review) {
        if (review == null || review.isBlank()) {
            return null;
        }
        String clean = review.strip();
        if (clean.length() > MAX_REVIEW) {
            throw new DomainException(ErrorCode.VALIDATION,
                    "The review can have at most " + MAX_REVIEW + " characters.", "Shorten the text.");
        }
        return clean;
    }

    /** "pages" or "minutes" */
    public static String unit(MediaKind kind) {
        return kind == MediaKind.BOOK ? "pages" : "minutes";
    }
}
