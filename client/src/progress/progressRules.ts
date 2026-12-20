/**
 * Progress rules on the device – the mirror of server/domain/progress/ProgressRules.java (FR-59 – FR-63, FR-75),
 * tested with rules/progress-rules.json (NFR-12) – and what the screens show of a progress (FR-61).
 */
import type { MediaItem, MediaKind } from '../catalog/types'
import type { Refusal } from '../catalog/copyRules'
import type { Progress, ProgressSession, ProgressStatus } from './types'

export const MAX_DURATION_MINUTES = 1440
export const MAX_SECTIONS = 100
export const MAX_REVIEW = 2000
const MILESTONES = [25, 50, 75]

/** The total of an item: the page count of a book, the runtime of a DVD (null if not entered). */
export const totalOf = (item: Pick<MediaItem, 'kind' | 'pageCount' | 'runtimeMinutes'>): number | null =>
  item.kind === 'BOOK' ? item.pageCount : item.runtimeMinutes

export const unit = (kind: MediaKind) => (kind === 'BOOK' ? 'pages' : 'minutes')

export interface SessionInput {
  kind: MediaKind
  total: number | null
  position: number
  status: ProgressStatus
  amount: number | null
  durationMinutes?: number | null
  sections?: string | null
  date?: string
  today?: string
}

/** What a session changes (see ProgressRules.Logged). */
export interface Logged {
  counted: number
  position: number
  status: ProgressStatus
  /** FR-62: more was entered than was left; the librarian is told */
  capped: boolean
  /** FR-75: 25, 50 or 75 (the highest passed), 100 when completed, or null */
  milestone: number | null
}

export type ProgressRefusal = Refusal & { code: string }

/** Null if the session can be recorded, otherwise the reason (NFR-2). */
export function sessionRefusal(s: SessionInput): ProgressRefusal | null {
  const book = s.kind === 'BOOK'
  if (s.status === 'COMPLETED')
    return { code: 'NOT_ALLOWED', message: 'This item is completed.', hint: 'Restart it to read or watch it again.' }
  if (s.total == null || s.total < 1)
    return book
      ? {
          code: 'VALIDATION',
          message: 'The book has no page count.',
          hint: 'Enter the number of pages first; the progress is counted against it.',
        }
      : {
          code: 'VALIDATION',
          message: 'The DVD has no runtime.',
          hint: 'Enter the runtime in minutes first; the progress is counted against it.',
        }
  if (s.amount == null || !Number.isFinite(s.amount) || s.amount < 1)
    return book
      ? {
          code: 'VALIDATION',
          message: 'The number of pages read must be at least 1.',
          hint: 'Enter how many pages you read in this session.',
        }
      : {
          code: 'VALIDATION',
          message: 'The number of minutes watched must be at least 1.',
          hint: 'Enter how many minutes you watched in this session.',
        }
  const d = s.durationMinutes
  if (d != null && (d < 1 || d > MAX_DURATION_MINUTES))
    return {
      code: 'VALIDATION',
      message: `The duration must be between 1 and ${MAX_DURATION_MINUTES} minutes.`,
      hint: 'Enter the length of the session in minutes, or leave it empty.',
    }
  const sections = s.sections?.trim()
  if (sections && sections.length > MAX_SECTIONS)
    return {
      code: 'VALIDATION',
      message: `The ${book ? 'chapters' : 'scenes'} can have at most ${MAX_SECTIONS} characters.`,
      hint: 'Shorten the text.',
    }
  if (s.date && s.today && s.date > s.today)
    return {
      code: 'VALIDATION',
      message: 'The date of a session cannot be in the future.',
      hint: 'Choose today or an earlier day.',
    }
  return null
}

/** FR-59 – FR-63: the session counted at the position (call sessionRefusal first). */
export function logSession(total: number, position: number, amount: number): Logged {
  const before = Math.min(Math.max(position, 0), total)
  const counted = Math.min(amount, total - before)
  const after = before + counted
  return {
    counted,
    position: after,
    status: after >= total ? 'COMPLETED' : 'IN_PROGRESS',
    capped: amount > total - before,
    milestone: milestone(before, after, total),
  }
}

/** FR-75: the highest milestone passed from before to after; 100 when the total is reached. */
export function milestone(before: number, after: number, total: number): number | null {
  if (total < 1 || after <= before) return null
  if (after >= total) return 100
  let passed: number | null = null
  for (const m of MILESTONES) if (100 * before < m * total && 100 * after >= m * total) passed = m
  return passed
}

/** FR-61: the percentage completed, rounded down (497 of 662 → 75). */
export const percent = (position: number, total: number) =>
  total < 1 ? 0 : Math.min(100, Math.floor((100 * Math.max(position, 0)) / total))

/** The sessions of the current reading (round). */
export const sessionsOfRound = (p: Pick<Progress, 'sessions' | 'round'>) => p.sessions.filter((s) => s.round === p.round)

/**
 * FR-61: the average reading speed of the recorded sessions with a duration – pages per minute (null if no session
 * has a duration).
 */
export function readingSpeed(sessions: Pick<ProgressSession, 'amount' | 'durationMinutes'>[]): number | null {
  let amount = 0
  let minutes = 0
  for (const s of sessions) {
    if (!s.durationMinutes || s.amount <= 0) continue
    amount += s.amount
    minutes += s.durationMinutes
  }
  return minutes > 0 ? amount / minutes : null
}

/** FR-61: the estimated remaining reading time in minutes (books only; null if the speed is unknown). */
export function estimatedMinutesLeft(remaining: number, sessions: ProgressSession[]): number | null {
  const speed = readingSpeed(sessions)
  if (!speed || remaining <= 0) return null
  return Math.round(remaining / speed)
}

/** "about 25 minutes", "about 1.5 hours", "about 3 hours" (scenario logReadingOnTheTrain: 184 min → 3 hours). */
export function formatDuration(minutes: number): string {
  if (minutes < 60) {
    const m = Math.max(5, Math.round(minutes / 5) * 5)
    return m >= 60 ? 'about 1 hour' : `about ${m} minutes`
  }
  const h = Math.round((minutes / 60) * 2) / 2
  return `about ${h} hour${h === 1 ? '' : 's'}`
}

/** "412 of 662 pages" */
export const positionText = (position: number, total: number | null, kind: MediaKind) =>
  total ? `${position} of ${total} ${unit(kind)}` : `${position} ${unit(kind)}`

/** What the progress card shows (FR-61). */
export interface ProgressSummary {
  status: ProgressStatus
  position: number
  total: number | null
  percent: number
  remaining: number | null
  /** books with timed sessions: minutes left at the average speed */
  minutesLeft: number | null
  /** pages per hour, rounded (books) */
  pagesPerHour: number | null
}

export function summarize(item: Pick<MediaItem, 'kind' | 'pageCount' | 'runtimeMinutes'>, p: Progress | undefined): ProgressSummary {
  const total = totalOf(item)
  const status = p?.status ?? 'NOT_STARTED'
  const position = p?.currentPosition ?? 0
  const remaining = total != null ? Math.max(0, total - position) : null
  const book = item.kind === 'BOOK'
  const speed = book && p ? readingSpeed(p.sessions) : null
  return {
    status,
    position,
    total,
    percent: total ? percent(position, total) : 0,
    remaining,
    minutesLeft: book && p && remaining != null ? estimatedMinutesLeft(remaining, p.sessions) : null,
    pagesPerHour: speed ? Math.round(speed * 60) : null,
  }
}

/** FR-75: the text of a milestone notification – the same as the server's (NotificationRules.milestone). */
export function milestoneMessage(m: number, title: string, kind: MediaKind, position: number, total: number): string {
  if (m >= 100) return `You finished ${kind === 'BOOK' ? 'reading' : 'watching'} “${title}”. Rate it on its page.`
  return `You passed ${m} % of “${title}” (${position} of ${total} ${unit(kind)}).`
}

/**
 * A session of the current reading is taken back (a mistake): the positions after it are counted again; the status
 * follows (the same as ProgressControl.deleteSession on the server).
 */
export function withoutSession(p: Progress, sessionId: string, total: number | null): Progress {
  const gone = p.sessions.find((s) => s.id === sessionId)
  if (!gone) return p
  const rest = p.sessions.filter((s) => s.id !== sessionId)
  if (gone.round !== p.round) return { ...p, sessions: rest }
  const cap = total ?? Number.MAX_SAFE_INTEGER
  let position = 0
  let last: string | null = p.round > 1 ? p.startedOn : null
  const sessions = rest.map((s) => {
    if (s.round !== p.round) return s
    position = Math.min(cap, position + s.amount)
    if (!last || s.date > last) last = s.date
    return { ...s, positionAfter: position }
  })
  const anyInRound = sessions.some((s) => s.round === p.round)
  const status: ProgressStatus =
    total != null && position >= total ? 'COMPLETED' : !anyInRound && p.round === 1 ? 'NOT_STARTED' : 'IN_PROGRESS'
  return {
    ...p,
    sessions,
    currentPosition: position,
    status,
    completedOn: status === 'COMPLETED' ? p.completedOn : null,
    lastSessionOn: last,
  }
}
