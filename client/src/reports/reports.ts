/**
 * Control object ReportControl of the analysis model, on the device: the inventory view (UC-13, FR-46, FR-48) and the
 * reports of UC-17 (FR-64), computed from the library data stored on this device – so they work offline as well and
 * appear at once. Pure functions; the screens add the names (useLibraryData.ts).
 */
import type { Copy, MediaItem } from '../catalog/types'
import { cents, lateFine, lira, owed } from '../fines/fineRules'
import type { Fine } from '../fines/types'
import { addDays, daysLate, isActive, isOverdue } from '../loans/loanRules'
import type { Loan } from '../loans/types'
import type { Progress } from '../progress/types'
import type { Reservation } from '../reservations/types'

// ------------------------------------------------------------------ periods (UC-17 step 2)

/** Dates YYYY-MM-DD, both included; null = open. */
export interface Period {
  from: string | null
  to: string | null
}

export type PeriodPreset = 'LAST_30' | 'THIS_YEAR' | 'ALL' | 'CUSTOM'

export function presetPeriod(preset: Exclude<PeriodPreset, 'CUSTOM'>, today: string): Period {
  switch (preset) {
    case 'LAST_30':
      return { from: addDays(today, -29), to: today }
    case 'THIS_YEAR':
      return { from: `${today.slice(0, 4)}-01-01`, to: today }
    case 'ALL':
      return { from: null, to: null }
  }
}

export const inPeriod = (date: string, p: Period) => (!p.from || date >= p.from) && (!p.to || date <= p.to)

// ------------------------------------------------------------------ inventory (UC-13)

export interface LowStockRow {
  item: MediaItem
  owned: number
  available: number
  threshold: number
}

export interface Inventory {
  items: number
  books: number
  dvds: number
  copies: number
  available: number
  onLoan: number
  held: number
  lost: number
  /** condition Damaged, whatever the status */
  damaged: number
  overdueLoans: number
  /** FR-48, UC-13 step 3: items whose Available copies are below the low-stock threshold (0 = off, decision 8) */
  lowStock: LowStockRow[]
}

export function inventory(items: MediaItem[], copies: Copy[], loans: Pick<Loan, 'returnDate' | 'dueDate'>[], today: string): Inventory {
  const byItem = new Map<string, Copy[]>()
  for (const c of copies) byItem.set(c.mediaItemId, [...(byItem.get(c.mediaItemId) ?? []), c])
  const count = (s: Copy['status']) => copies.filter((c) => c.status === s).length
  const lowStock: LowStockRow[] = []
  for (const item of items) {
    const own = byItem.get(item.id) ?? []
    const available = own.filter((c) => c.status === 'AVAILABLE').length
    if (item.lowStockThreshold > 0 && available < item.lowStockThreshold) {
      lowStock.push({ item, owned: own.length, available, threshold: item.lowStockThreshold })
    }
  }
  lowStock.sort((a, b) => a.available - b.available || a.item.title.localeCompare(b.item.title))
  return {
    items: items.length,
    books: items.filter((i) => i.kind === 'BOOK').length,
    dvds: items.filter((i) => i.kind === 'DVD').length,
    copies: copies.length,
    available: count('AVAILABLE'),
    onLoan: count('ON_LOAN'),
    held: count('HELD'),
    lost: count('LOST'),
    damaged: copies.filter((c) => c.condition === 'DAMAGED').length,
    overdueLoans: loans.filter((l) => isOverdue(l, today)).length,
    lowStock,
  }
}

// ------------------------------------------------------------------ overdue loans

export interface OverdueRow {
  loan: Loan
  daysLate: number
  /** the late fine if the copy came back today (UC-9 with the policy of the loan, decision 4) */
  fineSoFar: number
}

/** The overdue loans on {@code today}, the longest overdue first. */
export function overdueLoans(loans: Loan[], today: string): OverdueRow[] {
  return loans
    .filter((l) => isOverdue(l, today))
    .map((loan) => ({ loan, daysLate: daysLate(loan, today), fineSoFar: lateFine(loan.terms, loan.dueDate, today) }))
    .sort((a, b) => b.daysLate - a.daysLate || a.loan.dueDate.localeCompare(b.loan.dueDate))
}

// ------------------------------------------------------------------ outstanding fines

export interface PatronFines {
  patronId: string
  fines: Fine[]
  /** what is still owed (rest of partly paid fines included) */
  total: number
}

/** The open fines grouped by patron, the largest total first; {@code period} limits the issue date. */
export function outstandingFines(fines: Fine[], period: Period = { from: null, to: null }): PatronFines[] {
  const byPatron = new Map<string, Fine[]>()
  for (const f of fines) {
    if (owed(f) <= 0 || !inPeriod(f.issueDate, period)) continue
    byPatron.set(f.patronId, [...(byPatron.get(f.patronId) ?? []), f])
  }
  return [...byPatron.entries()]
    .map(([patronId, list]) => ({
      patronId,
      fines: list.sort((a, b) => a.issueDate.localeCompare(b.issueDate)),
      total: lira(list.reduce((s, f) => s + cents(owed(f)), 0)),
    }))
    .sort((a, b) => b.total - a.total)
}

// ------------------------------------------------------------------ most borrowed items

export interface BorrowCount {
  mediaItemId: string
  loans: number
}

/** The items lent most often in the period (by loan date), at most {@code limit}. */
export function mostBorrowed(loans: Pick<Loan, 'mediaItemId' | 'loanDate'>[], period: Period, limit = 10): BorrowCount[] {
  const counts = new Map<string, number>()
  for (const l of loans) if (inPeriod(l.loanDate, period)) counts.set(l.mediaItemId, (counts.get(l.mediaItemId) ?? 0) + 1)
  return [...counts.entries()]
    .map(([mediaItemId, n]) => ({ mediaItemId, loans: n }))
    .sort((a, b) => b.loans - a.loans)
    .slice(0, limit)
}

// ------------------------------------------------------------------ borrowing history of a patron

export interface PatronHistory {
  loans: Loan[]
  fines: Fine[]
  reservations: Reservation[]
  summary: {
    loans: number
    active: number
    returnedLate: number
    /** sum of all fines issued in the period */
    fined: number
    /** what is still owed of these fines */
    owed: number
    reservations: number
  }
}

/** Loans (by loan date), fines (by issue date) and reservations (by request date) of a patron in the period. */
export function patronHistory(
  patronId: string,
  loans: Loan[],
  fines: Fine[],
  reservations: Reservation[],
  period: Period,
): PatronHistory {
  const own = loans
    .filter((l) => l.patronId === patronId && inPeriod(l.loanDate, period))
    .sort((a, b) => b.loanDate.localeCompare(a.loanDate))
  const ownFines = fines.filter((f) => f.patronId === patronId && inPeriod(f.issueDate, period))
  const ownReservations = reservations.filter((r) => r.patronId === patronId && inPeriod(r.requestDate, period))
  return {
    loans: own,
    fines: ownFines.sort((a, b) => b.issueDate.localeCompare(a.issueDate)),
    reservations: ownReservations.sort((a, b) => b.requestDate.localeCompare(a.requestDate)),
    summary: {
      loans: own.length,
      active: own.filter(isActive).length,
      returnedLate: own.filter((l) => !isActive(l) && !l.lost && daysLate(l, l.returnDate!) > 0).length,
      fined: lira(ownFines.reduce((s, f) => s + cents(f.amount), 0)),
      owed: lira(ownFines.reduce((s, f) => s + cents(owed(f)), 0)),
      reservations: ownReservations.length,
    },
  }
}

// ------------------------------------------------------------------ reading and viewing statistics (FR-64)

export interface ItemStatistics {
  mediaItemId: string
  sessions: number
  /** pages (book) or minutes (DVD) in the period */
  amount: number
  /** the durations entered for the sessions of a book */
  readingMinutes: number
}

export interface MonthStatistics {
  /** YYYY-MM */
  month: string
  pages: number
  minutes: number
  sessions: number
}

export interface ReadingStatistics {
  sessions: number
  pagesRead: number
  minutesWatched: number
  /** the durations entered for reading sessions */
  readingMinutes: number
  /** pages per hour of the reading sessions with a duration (null: none) */
  pagesPerHour: number | null
  booksCompleted: number
  dvdsCompleted: number
  items: ItemStatistics[]
  months: MonthStatistics[]
}

/**
 * FR-64: pages read and minutes watched in the period (by session date), per item and per month; the items completed
 * in the period (by completion date) and the reading pace. Sessions of items that are no longer in the catalog are
 * left out.
 */
export function readingStatistics(progress: Progress[], item: Map<string, MediaItem>, period: Period): ReadingStatistics {
  const stats: ReadingStatistics = {
    sessions: 0,
    pagesRead: 0,
    minutesWatched: 0,
    readingMinutes: 0,
    pagesPerHour: null,
    booksCompleted: 0,
    dvdsCompleted: 0,
    items: [],
    months: [],
  }
  const months = new Map<string, MonthStatistics>()
  let timedPages = 0
  let timedMinutes = 0
  for (const p of progress) {
    const it = item.get(p.id)
    if (!it) continue
    const book = it.kind === 'BOOK'
    const row: ItemStatistics = { mediaItemId: p.id, sessions: 0, amount: 0, readingMinutes: 0 }
    for (const s of p.sessions) {
      if (!inPeriod(s.date, period)) continue
      row.sessions++
      row.amount += s.amount
      const m = months.get(s.date.slice(0, 7)) ?? { month: s.date.slice(0, 7), pages: 0, minutes: 0, sessions: 0 }
      m.sessions++
      if (book) {
        m.pages += s.amount
        stats.pagesRead += s.amount
        if (s.durationMinutes) {
          row.readingMinutes += s.durationMinutes
          stats.readingMinutes += s.durationMinutes
          timedPages += s.amount
          timedMinutes += s.durationMinutes
        }
      } else {
        m.minutes += s.amount
        stats.minutesWatched += s.amount
      }
      months.set(m.month, m)
    }
    stats.sessions += row.sessions
    if (row.sessions > 0) stats.items.push(row)
    if (p.status === 'COMPLETED' && p.completedOn && inPeriod(p.completedOn, period)) {
      if (book) stats.booksCompleted++
      else stats.dvdsCompleted++
    }
  }
  stats.pagesPerHour = timedMinutes > 0 ? Math.round((timedPages / timedMinutes) * 60) : null
  stats.items.sort(
    (a, b) => b.sessions - a.sessions || (item.get(a.mediaItemId)?.title ?? '').localeCompare(item.get(b.mediaItemId)?.title ?? ''),
  )
  stats.months = [...months.values()].sort((a, b) => b.month.localeCompare(a.month))
  return stats
}
