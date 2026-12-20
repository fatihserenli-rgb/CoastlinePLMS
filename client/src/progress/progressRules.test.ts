import { describe, expect, it } from 'vitest'
import shared from '../../../rules/progress-rules.json'
import type { MediaKind } from '../catalog/types'
import {
  estimatedMinutesLeft,
  formatDuration,
  logSession,
  percent,
  readingSpeed,
  sessionRefusal,
  summarize,
  withoutSession,
} from './progressRules'
import type { Progress, ProgressSession, ProgressStatus } from './types'

// the vectors shared with the server (server: ProgressRulesTest)
interface SessionVector {
  name: string
  kind: MediaKind
  total: number | null
  position: number
  status?: ProgressStatus
  amount: number | null
  durationMinutes?: number
  sections?: string
  date?: string
  today?: string
  result?: { counted: number; position: number; status: ProgressStatus; capped: boolean; milestone: number | null }
  refusal?: { code: string; message: string; hint: string }
}
const vectors = shared as unknown as {
  session: SessionVector[]
  percent: { position: number; total: number; percent: number }[]
}

describe('a session (FR-59 – FR-63, FR-75) – shared vectors', () => {
  for (const c of vectors.session) {
    it(c.name, () => {
      const input = {
        kind: c.kind,
        total: c.total,
        position: c.position,
        status: c.status ?? (c.position === 0 ? 'NOT_STARTED' : 'IN_PROGRESS'),
        amount: c.amount,
        durationMinutes: c.durationMinutes ?? null,
        sections: c.sections ?? null,
        date: c.date ?? '2026-11-11',
        today: c.today ?? '2026-11-11',
      } as const
      const refusal = sessionRefusal(input)
      if (c.refusal) expect(refusal).toEqual(c.refusal)
      else {
        expect(refusal).toBeNull()
        expect(logSession(c.total!, c.position, c.amount!)).toEqual(c.result)
      }
    })
  }
})

describe('the percentage (FR-61) – shared vectors', () => {
  for (const c of vectors.percent) {
    it(`${c.position} of ${c.total}`, () => expect(percent(c.position, c.total)).toBe(c.percent))
  }
})

const session = (id: string, amount: number, positionAfter: number, over: Partial<ProgressSession> = {}): ProgressSession => ({
  id,
  round: 1,
  date: '2026-11-11',
  amount,
  positionAfter,
  sections: null,
  durationMinutes: null,
  createdAt: '2026-11-11T20:00:00Z',
  ...over,
})
const wind = { kind: 'BOOK' as const, pageCount: 662, runtimeMinutes: null }
const progress = (sessions: ProgressSession[], over: Partial<Progress> = {}): Progress => ({
  id: 'wind',
  status: 'IN_PROGRESS',
  currentPosition: sessions.filter((s) => s.round === (over.round ?? 1)).reduce((n, s) => n + s.amount, 0),
  round: 1,
  review: null,
  startedOn: '2026-11-04',
  completedOn: null,
  lastSessionOn: '2026-11-11',
  sessions,
  createdAt: '',
  updatedAt: '',
  version: 1,
  ...over,
})

describe('what the progress card shows (FR-61)', () => {
  it('scenario trackReadingProgress: 412 of 662 pages (62 %), 250 remaining', () => {
    const p = progress([session('a', 367, 367, { date: '2026-11-04' }), session('b', 45, 412)])
    expect(summarize(wind, p)).toEqual({
      status: 'IN_PROGRESS',
      position: 412,
      total: 662,
      percent: 62,
      remaining: 250,
      minutesLeft: null, // no session with a duration yet
      pagesPerHour: null,
    })
  })

  it('scenario logReadingOnTheTrain: 85 pages in 95 minutes – about 3 hours of reading left', () => {
    const sessions = [session('a', 367, 367), session('b', 45, 412), session('c', 85, 497, { durationMinutes: 95 })]
    expect(readingSpeed(sessions)).toBeCloseTo(85 / 95)
    const s = summarize(wind, progress(sessions))
    expect(s).toMatchObject({ position: 497, percent: 75, remaining: 165, minutesLeft: 184, pagesPerHour: 54 })
    expect(formatDuration(s.minutesLeft!)).toBe('about 3 hours')
  })

  it('the average speed counts only the sessions with a duration; DVDs have no estimate', () => {
    const sessions = [session('a', 60, 60, { durationMinutes: 60 }), session('b', 30, 90, { durationMinutes: 90 })]
    expect(estimatedMinutesLeft(90, sessions)).toBe(150) // 90 pages in 150 minutes
    expect(summarize({ kind: 'DVD', pageCount: null, runtimeMinutes: 169 }, progress(sessions)).minutesLeft).toBeNull()
  })

  it('an item without progress has not been started; without a total there is no percentage', () => {
    expect(summarize(wind, undefined)).toMatchObject({ status: 'NOT_STARTED', position: 0, percent: 0, remaining: 662 })
    expect(summarize({ kind: 'BOOK', pageCount: null, runtimeMinutes: null }, undefined)).toMatchObject({
      total: null,
      remaining: null,
    })
  })

  it('formats the remaining time', () => {
    expect(formatDuration(3)).toBe('about 5 minutes')
    expect(formatDuration(23)).toBe('about 25 minutes')
    expect(formatDuration(58)).toBe('about 1 hour')
    expect(formatDuration(95)).toBe('about 1.5 hours')
    expect(formatDuration(184)).toBe('about 3 hours')
  })
})

describe('deleting a session', () => {
  it('takes its pages back and counts the positions again', () => {
    const p = progress([session('a', 100, 100, { date: '2026-11-01' }), session('b', 45, 145), session('c', 55, 200)])
    const after = withoutSession(p, 'b', 662)
    expect(after.currentPosition).toBe(155)
    expect(after.sessions.map((s) => s.positionAfter)).toEqual([100, 155])
    expect(after.status).toBe('IN_PROGRESS')
  })

  it('a completed item is in progress again; without sessions it is not started', () => {
    const done = progress([session('a', 600, 600), session('b', 62, 662)], { status: 'COMPLETED', completedOn: '2026-11-11' })
    expect(withoutSession(done, 'b', 662)).toMatchObject({ status: 'IN_PROGRESS', currentPosition: 600, completedOn: null })
    expect(withoutSession(progress([session('a', 10, 10)]), 'a', 662)).toMatchObject({
      status: 'NOT_STARTED',
      currentPosition: 0,
      lastSessionOn: null,
    })
  })

  it('a session of an earlier reading only leaves the history (UC-15 4a)', () => {
    const p = progress([session('a', 662, 662), session('b', 20, 20, { round: 2 })], { round: 2, currentPosition: 20 })
    expect(withoutSession(p, 'a', 662)).toMatchObject({ currentPosition: 20, status: 'IN_PROGRESS' })
  })
})
