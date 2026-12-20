/**
 * Lending rules on the device – the mirror of server/domain/loan/LoanRules.java (FR-27, FR-28, FR-32, FR-33,
 * FR-44, roadmap decisions 4 – 6). They let the librarian lend, return and renew offline (FR-79); the server checks every
 * change again. Both are tested with rules/loan-rules.json (NFR-12).
 */
import type { Refusal } from '../catalog/copyRules'
import type { CopyStatus } from '../catalog/types'
import { formatAmount, formatDate } from '../lib/format'
import type { PatronStatus } from '../patrons/types'
import type { Loan } from './types'

export interface LoanRefusal extends Refusal {
  code: string
}

const DAY_MS = 86_400_000

/** YYYY-MM-DD as a UTC date, so that summer time does not change the arithmetic. */
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`)

export function addDays(date: string, days: number): string {
  return new Date(utc(date) + days * DAY_MS).toISOString().slice(0, 10)
}

/** Whole days from {@code from} to {@code to} (negative if {@code to} is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS)
}

/** "15.11.2026" for "2026-11-15" (NFR-4). */
export function showDate(date: string): string {
  return formatDate(`${date}T12:00:00`)
}

/** FR-27: the due date is the loan date plus the loan period. */
export function dueDate(loanDate: string, loanPeriodDays: number): string {
  return addDays(loanDate, loanPeriodDays)
}

export const isActive = (loan: Pick<Loan, 'returnDate'>) => loan.returnDate == null

/** Glossary "Overdue": the due date has passed while the copy has not been returned. */
export function isOverdue(loan: Pick<Loan, 'returnDate' | 'dueDate'>, today: string): boolean {
  return isActive(loan) && today > loan.dueDate
}

/** Days after the due date (0 if not late); for a closed loan up to the return date. */
export function daysLate(loan: Pick<Loan, 'returnDate' | 'dueDate'>, today: string): number {
  return Math.max(0, daysBetween(loan.dueDate, loan.returnDate ?? today))
}

/** What the rules need to know about a patron (server: PatronStanding). */
export interface PatronStanding {
  name: string
  status: PatronStatus
  activeLoans: number
  overdueLoans: number
  /** what the patron still owes (the rest of partly paid fines included), TL */
  unpaidFines: number
  /** of the current policy, TL */
  blockingThreshold: number
}

/** The fines part of the standing (see unpaidTotal in fines/fineRules.ts). */
export interface FineStanding {
  unpaidFines: number
  blockingThreshold: number
}

export function standingOf(
  patron: { name: string; status: PatronStatus },
  loansOfPatron: Pick<Loan, 'returnDate' | 'dueDate'>[],
  today: string,
  fines: FineStanding = { unpaidFines: 0, blockingThreshold: Infinity },
): PatronStanding {
  const active = loansOfPatron.filter(isActive)
  return {
    name: patron.name,
    status: patron.status,
    activeLoans: active.length,
    overdueLoans: active.filter((l) => isOverdue(l, today)).length,
    ...fines,
  }
}

/** Decision 6: unpaid fines block when they are more than the threshold (kuruş, so that 5,00 = 5,00). */
export const finesAboveThreshold = (s: FineStanding) =>
  Math.round(s.unpaidFines * 100) > Math.round(s.blockingThreshold * 100)

/** FR-44: an overdue loan or unpaid fines above the blocking threshold block the patron. */
export const isBlocked = (s: PatronStanding) => s.overdueLoans > 0 || finesAboveThreshold(s)

/** "1 overdue loan and unpaid fines of 6,00 TL (blocking threshold 5,00 TL)" */
export function blockedBecause(s: PatronStanding): string {
  const why: string[] = []
  if (s.overdueLoans > 0) why.push(`${s.overdueLoans} overdue loan${s.overdueLoans === 1 ? '' : 's'}`)
  if (finesAboveThreshold(s))
    why.push(`unpaid fines of ${formatAmount(s.unpaidFines)} (blocking threshold ${formatAmount(s.blockingThreshold)})`)
  return why.join(' and ')
}

/** What ends the block (NFR-2). */
export function unblockHint(s: PatronStanding): string {
  const loans = `the return of the overdue loan${s.overdueLoans === 1 ? '' : 's'}`
  if (s.overdueLoans > 0 && finesAboveThreshold(s)) return `Record ${loans} and the payment of the fines first.`
  if (s.overdueLoans > 0) return `Record ${loans} first.`
  return 'Record the payment of the fines (or waive them) first.'
}

const blocked = (s: PatronStanding): LoanRefusal => ({
  code: 'PATRON_BLOCKED',
  message: `${s.name} is blocked: ${blockedBecause(s)}.`,
  hint: unblockHint(s),
})

/** FR-28, UC-7 step 3: null if the copy may be lent to the patron, otherwise the reason. */
export function lendRefusal(
  patron: PatronStanding,
  borrowingLimit: number,
  copy: CopyStatus,
  heldForThisPatron = false,
): LoanRefusal | null {
  if (patron.status === 'DEACTIVATED')
    return {
      code: 'NOT_ALLOWED',
      message: `${patron.name} is deactivated and cannot borrow.`,
      hint: 'Reactivate the patron first.',
    }
  if (isBlocked(patron)) return blocked(patron)
  if (patron.activeLoans >= borrowingLimit)
    return {
      code: 'BORROWING_LIMIT_REACHED',
      message: `${patron.name} has reached the borrowing limit (${patron.activeLoans} of ${borrowingLimit} loans).`,
      hint: 'Record a return first, or raise the borrowing limit in the settings.',
    }
  return copyRefusal(copy, heldForThisPatron)
}

/** The copy part of FR-28. */
export function copyRefusal(copy: CopyStatus, heldForThisPatron = false): LoanRefusal | null {
  switch (copy) {
    case 'AVAILABLE':
      return null
    case 'ON_LOAN':
      return {
        code: 'COPY_NOT_AVAILABLE',
        message: 'The copy is already on loan.',
        hint: 'Choose another copy, or record the return of this one first.',
      }
    case 'LOST':
      return {
        code: 'COPY_NOT_AVAILABLE',
        message: 'The copy is recorded as lost.',
        hint: 'Mark it as found first, or choose another copy.',
      }
    case 'HELD':
      return heldForThisPatron
        ? null
        : {
            code: 'COPY_NOT_AVAILABLE',
            message: "The copy is held for another patron's reservation.",
            hint: 'Reserve the item for this patron instead.',
          }
  }
}

export type RenewResult = { dueDate: string; refusal?: undefined } | { refusal: LoanRefusal; dueDate?: undefined }

/**
 * FR-32, FR-33, UC-10: the new due date is the current due date plus the loan period of the loan (decisions 4, 5).
 */
export function renew(
  loan: Pick<Loan, 'returnDate' | 'dueDate' | 'renewalCount'> & { terms: Pick<Loan['terms'], 'loanPeriodDays' | 'maxRenewals'> },
  patron: PatronStanding,
  reservationWaiting = false,
): RenewResult {
  if (loan.returnDate)
    return {
      refusal: {
        code: 'NOT_ALLOWED',
        message: `The loan was already closed on ${showDate(loan.returnDate)}.`,
        hint: 'Reload the loans; another device may have recorded the return.',
      },
    }
  const max = loan.terms.maxRenewals
  if (loan.renewalCount >= max)
    return {
      refusal: {
        code: 'RENEWAL_NOT_ALLOWED',
        message:
          max === 0
            ? 'Loans cannot be renewed: the library policy allows no renewals.'
            : `The loan has reached the maximum of ${max} renewal${max === 1 ? '' : 's'}.`,
        hint: 'Record the return; the copy can then be lent again.',
      },
    }
  if (reservationWaiting)
    return {
      refusal: {
        code: 'RENEWAL_NOT_ALLOWED',
        message: 'Another patron is waiting for this item (reservation).',
        hint: 'Record the return, so that the copy can be held for the waiting patron.',
      },
    }
  if (isBlocked(patron)) return { refusal: blocked(patron) }
  return { dueDate: addDays(loan.dueDate, loan.terms.loanPeriodDays) }
}

/** "due in 3 days", "due today", "2 days overdue" */
export function dueText(loan: Pick<Loan, 'returnDate' | 'dueDate'>, today: string): string {
  const d = daysBetween(today, loan.dueDate)
  if (d > 1) return `due in ${d} days`
  if (d === 1) return 'due tomorrow'
  if (d === 0) return 'due today'
  return `${-d} day${d === -1 ? '' : 's'} overdue`
}
