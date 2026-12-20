/**
 * FR-81, UC-23 4a: resolving a change that conflicts with a change of another device. The librarian keeps either the
 * version of this device or the version of the other device; changes that did not conflict are kept in both cases.
 */
import { showDate } from '../loans/loanRules'
import type { CommandPayloads } from './commands'
import type { ConflictEntry } from './db'
import { db } from './db'
import type { SyncEngine } from './engine'

type EditPayload = { id: string; changes: Record<string, unknown> }

/** Keeps the version of this device: the change is sent again (it is checked against the newest version). */
export async function keepMine(engine: SyncEngine, c: ConflictEntry) {
  if (c.details.kind === 'LOAN') {
    // the loan of the other device is cancelled; the loan keeps the time it was made on this device
    const p = c.payload as CommandPayloads['LendCopy']
    await engine.enqueue('LendCopy', { ...p, replaceLoanId: c.details.loanId }, { createdAt: c.createdAt })
  } else {
    const p = c.payload as EditPayload
    await engine.enqueue(c.type as 'UpdateMediaItem', { id: p.id, changes: p.changes })
  }
  await db.conflicts.delete(c.seq!)
}

/** Keeps the version of the other device; the fields this device changed without a conflict are still saved. */
export async function keepTheirs(engine: SyncEngine, c: ConflictEntry) {
  if (c.details.kind === 'EDIT') {
    const p = c.payload as EditPayload
    const conflicting = new Set(c.details.fields.map((f) => f.field))
    const rest = Object.fromEntries(Object.entries(p.changes).filter(([k]) => !conflicting.has(k)))
    if (Object.keys(rest).length > 0) await engine.enqueue(c.type as 'UpdateMediaItem', { id: p.id, changes: rest })
  }
  await db.conflicts.delete(c.seq!)
}

/** The fields changed without a conflict (they are saved whichever version is kept). */
export function otherChanges(c: ConflictEntry): string[] {
  if (c.details.kind !== 'EDIT') return []
  const conflicting = new Set(c.details.fields.map((f) => f.field))
  return Object.keys((c.payload as EditPayload).changes).filter((k) => !conflicting.has(k))
}

const LABELS: Record<string, string> = {
  title: 'Title',
  genre: 'Genre',
  language: 'Language',
  year: 'Year',
  tags: 'Tags',
  notes: 'Notes',
  lowStockThreshold: 'Low-stock threshold',
  isbn: 'ISBN',
  authors: 'Authors',
  publisher: 'Publisher',
  pageCount: 'Pages',
  director: 'Director',
  studio: 'Studio',
  runtimeMinutes: 'Runtime (minutes)',
  discFormat: 'Disc format',
  onlineMetadata: 'Online information',
  personalRating: 'My rating',
  shelfLocation: 'Shelf',
  condition: 'Condition',
  acquisitionDate: 'Acquired',
  name: 'Name',
  email: 'E-mail',
  phone: 'Phone',
  loanPeriodDays: 'Loan period (days)',
  maxRenewals: 'Maximum renewals',
  borrowingLimit: 'Borrowing limit',
  dailyFineRate: 'Daily fine rate',
  gracePeriodDays: 'Grace period (days)',
  maxFinePerLoan: 'Maximum fine per loan',
  blockingThreshold: 'Blocking threshold',
  holdPeriodDays: 'Hold period (days)',
  reminderDays: 'Reminder (days before due)',
  readingReminderDays: 'Reading reminder interval (days)',
}

/** "Shelf location" for "shelfLocation". */
export const fieldLabel = (field: string) =>
  LABELS[field] ?? field.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())

/** A value as the dialog shows it: "–" for nothing, lists with commas, dates as DD.MM.YYYY. */
export function showValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '–'
  if (Array.isArray(value)) return value.length ? value.join(', ') : '–'
  if (typeof value === 'object') {
    const source = (value as { source?: string }).source
    return source ? `from ${source === 'OMDB' ? 'OMDb' : 'Google Books'}` : '(details)'
  }
  if (field === 'personalRating') return `${value} ★`
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return showDate(value)
  if (field === 'condition' && typeof value === 'string') return value.charAt(0) + value.slice(1).toLowerCase()
  return String(value)
}

