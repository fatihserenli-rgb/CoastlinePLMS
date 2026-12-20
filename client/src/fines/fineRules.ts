/**
 * Fine rules on the device – the mirror of server/domain/fine/FineRules.java (FR-41 – FR-45, UC-9, UC-12). Amounts
 * are computed in kuruş (whole numbers), so that 0,10 TL stays exact. Both sides are tested with
 * rules/fine-rules.json (NFR-12).
 */
import { formatAmount } from '../lib/format'
import type { LoanRefusal } from '../loans/loanRules'
import { daysBetween } from '../loans/loanRules'
import type { LoanTerms } from '../loans/types'
import type { Fine, FineStatus } from './types'

export const MAX_AMOUNT = 100000

/** TL → kuruş */
export const cents = (tl: number) => Math.round(tl * 100)
/** kuruş → TL */
export const lira = (c: number) => c / 100

/** UC-9 step 1: days late beyond the grace period of the loan (decision 4). */
export function daysCharged(terms: Pick<LoanTerms, 'gracePeriodDays'>, dueDate: string, returnDate: string): number {
  return Math.max(0, daysBetween(dueDate, returnDate) - terms.gracePeriodDays)
}

/**
 * FR-41, UC-9 step 2: daily fine rate × days beyond the grace period, at most the maximum fine per loan. 0 means no
 * fine (UC-9 1a). Scenario lateReturnWithFine: 15.11. → 19.11., grace 1, 2 TL → 6 TL.
 */
export function lateFine(
  terms: Pick<LoanTerms, 'gracePeriodDays' | 'dailyFineRate' | 'maxFinePerLoan'>,
  dueDate: string,
  returnDate: string,
): number {
  const amount = cents(terms.dailyFineRate) * daysCharged(terms, dueDate, returnDate)
  return lira(Math.min(amount, cents(terms.maxFinePerLoan)))
}

const isOpen = (status: FineStatus) => status === 'UNPAID' || status === 'PARTIALLY_PAID'

/** What the patron still owes for this fine (0 when Paid or Waived). */
export const owed = (f: Pick<Fine, 'status' | 'outstandingAmount'>) => (isOpen(f.status) ? f.outstandingAmount : 0)

/** The sum of what a patron still owes (FR-44, decision 6: the rest of partly paid fines included). */
export const unpaidTotal = (fines: Pick<Fine, 'status' | 'outstandingAmount'>[]) =>
  lira(fines.reduce((sum, f) => sum + cents(owed(f)), 0))

function closedRefusal(status: FineStatus): LoanRefusal | null {
  if (status === 'PAID')
    return { code: 'NOT_ALLOWED', message: 'The fine is already paid.', hint: 'Nothing is owed for this fine any more.' }
  if (status === 'WAIVED')
    return { code: 'NOT_ALLOWED', message: 'The fine was waived.', hint: 'Nothing is owed for this fine any more.' }
  return null
}

const hasMoreThanTwoDecimals = (x: number) => Math.abs(x * 100 - Math.round(x * 100)) > 1e-6

/** FR-42, UC-12 2a: null if the payment may be recorded, otherwise the reason. */
export function paymentRefusal(fine: Pick<Fine, 'status' | 'outstandingAmount'>, amount: number): LoanRefusal | null {
  const closed = closedRefusal(fine.status)
  if (closed) return closed
  if (!Number.isFinite(amount) || amount <= 0)
    return { code: 'VALIDATION', message: 'Enter an amount greater than 0,00 TL.', hint: 'Enter the amount the patron pays.' }
  if (hasMoreThanTwoDecimals(amount))
    return { code: 'VALIDATION', message: 'Enter the amount with at most two decimals.', hint: 'For example 6,50.' }
  if (cents(amount) > cents(fine.outstandingAmount))
    return {
      code: 'PAYMENT_TOO_LARGE',
      message: `The payment of ${formatAmount(amount)} is more than the outstanding ${formatAmount(fine.outstandingAmount)}.`,
      hint: `Enter at most ${formatAmount(fine.outstandingAmount)}.`,
    }
  return null
}

/** FR-42: the fine after the payment. */
export function afterPayment(
  fine: Pick<Fine, 'outstandingAmount'>,
  amount: number,
): { outstandingAmount: number; status: FineStatus } {
  const rest = cents(fine.outstandingAmount) - cents(amount)
  return { outstandingAmount: lira(rest), status: rest === 0 ? 'PAID' : 'PARTIALLY_PAID' }
}

/** FR-43, UC-12 2b: null if the waiver may be saved, otherwise the reason. */
export function waiverRefusal(fine: Pick<Fine, 'status'>, reason: string): LoanRefusal | null {
  const closed = closedRefusal(fine.status)
  if (closed) return closed
  if (!reason.trim())
    return {
      code: 'VALIDATION',
      message: 'Enter the reason for the waiver.',
      hint: 'A fine can only be waived with a reason.',
    }
  return null
}

/** FR-45: the replacement fine for a lost copy (0 = none). */
export function replacementRefusal(amount: number): LoanRefusal | null {
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT || hasMoreThanTwoDecimals(amount))
    return {
      code: 'VALIDATION',
      message: 'The replacement fine must be between 0 and 100000 TL.',
      hint: 'Correct the amount; 0 records the loss without a fine.',
    }
  return null
}
