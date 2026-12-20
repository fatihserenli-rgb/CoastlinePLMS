/**
 * Validation of the library policy on the device (FR-65, UC-18 step 3) – the mirror of the server rules
 * (server: domain/library/PolicyRules.java). Both are tested with rules/policy-validation.json.
 */
import type { LibraryPolicy } from '../auth/types'
import type { FieldErrors } from '../catalog/rules'

export type PolicyInput = { [K in keyof LibraryPolicy]: number | null }

export function validatePolicy(p: PolicyInput): FieldErrors {
  const e: FieldErrors = {}
  const range = (field: keyof LibraryPolicy, min: number, max: number, message: string) => {
    const v = p[field]
    if (v == null || Number.isNaN(v)) e[field] = 'Enter a value.'
    else if (!Number.isInteger(v) || v < min || v > max) e[field] = message
  }
  const amount = (field: keyof LibraryPolicy, max: number, message: string) => {
    const v = p[field]
    if (v == null || Number.isNaN(v)) e[field] = 'Enter a value.'
    else if (v < 0 || v > max) e[field] = message
    else if (Math.abs(Math.round(v * 100) - v * 100) > 1e-6) e[field] = 'Amounts can have at most two decimal places.'
  }
  range('loanPeriodDays', 1, 365, 'The loan period must be between 1 and 365 days.')
  range('maxRenewals', 0, 20, 'The number of renewals must be between 0 and 20.')
  range('borrowingLimit', 1, 100, 'The borrowing limit must be between 1 and 100 loans.')
  amount('dailyFineRate', 1000, 'The daily fine must be between 0 and 1000 TL.')
  range('gracePeriodDays', 0, 30, 'The grace period must be between 0 and 30 days.')
  amount('maxFinePerLoan', 100000, 'The maximum fine per loan must be between 0 and 100000 TL.')
  amount('blockingThreshold', 100000, 'The blocking threshold must be between 0 and 100000 TL.')
  range('holdPeriodDays', 1, 30, 'The hold period must be between 1 and 30 days.')
  range('reminderDays', 0, 30, 'The reminder must be between 0 and 30 days before the due date.')
  range('readingReminderDays', 1, 365, 'The reading reminder interval must be between 1 and 365 days.')

  if (!e.maxFinePerLoan && !e.dailyFineRate && p.maxFinePerLoan! < p.dailyFineRate!)
    e.maxFinePerLoan = 'The maximum fine per loan cannot be lower than the daily fine.'
  if (!e.reminderDays && !e.loanPeriodDays && p.reminderDays! >= p.loanPeriodDays!)
    e.reminderDays = 'The reminder must come before the end of the loan period (fewer days than the loan period).'
  return e
}

/** The changed values only (FR-65: what the librarian changed is sent). */
export function policyChanges(before: LibraryPolicy, after: LibraryPolicy): Partial<LibraryPolicy> {
  const changes: Partial<LibraryPolicy> = {}
  for (const key of Object.keys(after) as (keyof LibraryPolicy)[]) {
    if (key in before && before[key] !== after[key]) changes[key] = after[key]
  }
  return changes
}
