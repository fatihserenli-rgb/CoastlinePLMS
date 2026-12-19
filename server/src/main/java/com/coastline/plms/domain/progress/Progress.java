package com.coastline.plms.domain.progress;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Class Progress of the analysis model: the librarian's reading or viewing progress for one media item (association
 * MediaItem – Progress, 1 to 0..1), so it is identified by the media item. The personal rating of the class is kept
 * with the media item (decision 46). {@code round} counts the readings: a restart of a completed item (UC-15 4a)
 * begins a new round; the sessions of earlier rounds stay in the history.
 *
 * @param lastSessionOn the day of the last session of the round (or of the restart) – FR-74 counts from it
 */
public record Progress(UUID mediaItemId, UUID libraryId, ProgressStatus status, int currentPosition, int round,
        String review, LocalDate startedOn, LocalDate completedOn, LocalDate lastSessionOn, List<Session> sessions,
        Instant createdAt, Instant updatedAt, long version) {

    public Progress {
        sessions = List.copyOf(sessions);
    }

    /**
     * Class ProgressSession (composition Progress ◆ ProgressSession): one reading or viewing session.
     *
     * @param amount pages read or minutes watched, as counted (FR-62: at most up to the total)
     * @param positionAfter the current position after the session
     * @param sections the chapters completed or the scenes viewed, as the librarian wrote them
     * @param durationMinutes how long the session took, if entered (FR-61: reading speed)
     */
    public record Session(UUID id, int round, LocalDate date, int amount, int positionAfter, String sections,
            Integer durationMinutes, Instant createdAt) {
    }

    /** No progress yet (UC-15 entry: the media item is in the catalog). */
    public static Progress notStarted(UUID mediaItemId, UUID libraryId, Instant now) {
        return new Progress(mediaItemId, libraryId, ProgressStatus.NOT_STARTED, 0, 1, null, null, null, null,
                List.of(), now, now, 0);
    }

    public List<Session> sessionsOfRound() {
        return sessions.stream().filter(s -> s.round() == round).toList();
    }
}
