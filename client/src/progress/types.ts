/** Progress as the server sends it (server: ProgressSync.ProgressView). */

/** Figure 3.15: NotStarted → InProgress → Completed; a restart leads back to InProgress (UC-15 4a). */
export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'

/** Class ProgressSession: one reading or viewing session (FR-59, FR-60, FR-76). */
export interface ProgressSession {
  id: string
  /** the reading the session belongs to (a restart begins the next one) */
  round: number
  date: string // YYYY-MM-DD
  /** pages read or minutes watched, as counted (FR-62: at most up to the total) */
  amount: number
  positionAfter: number
  /** the chapters completed or the scenes viewed */
  sections: string | null
  durationMinutes: number | null
  createdAt: string
}

/** Class Progress of a media item; id = the media item (one progress per item). */
export interface Progress {
  id: string
  status: ProgressStatus
  currentPosition: number
  round: number
  review: string | null
  startedOn: string | null
  completedOn: string | null
  /** the reading reminder (FR-74) counts from it */
  lastSessionOn: string | null
  sessions: ProgressSession[]
  createdAt: string
  updatedAt: string
  version: number
}

export const PROGRESS_STATUS_LABEL: Record<ProgressStatus, string> = {
  NOT_STARTED: 'Not started',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
}

export const PROGRESS_STATUS_COLOR: Record<ProgressStatus, string> = {
  NOT_STARTED: 'gray',
  IN_PROGRESS: 'blue',
  COMPLETED: 'teal',
}
