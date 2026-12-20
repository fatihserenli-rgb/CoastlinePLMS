import { describe, expect, it } from 'vitest'
import shared from '../../../rules/loan-rules.json'
import type { CopyStatus } from '../catalog/types'
import type { PatronStatus } from '../patrons/types'
import { daysLate, dueDate, dueText, isOverdue, lendRefusal, renew, standingOf, type PatronStanding } from './loanRules'

// the vectors shared with the server (server: LoanRulesTest)
interface Patron {
  status: PatronStatus
  activeLoans: number
  overdueLoans: number
  unpaidFines?: number
  blockingThreshold?: number
}
interface Refusal {
  code: string
  message: string
  hint: string
}
const vectors = shared as unknown as {
  dueDate: { name: string; loanDate: string; loanPeriodDays: number; dueDate: string }[]
  overdue: { name: string; dueDate: string; today: string; overdue: boolean; daysLate: number }[]
  lend: {
    name: string
    patron: Patron
    borrowingLimit: number
    copyStatus: CopyStatus
    heldForPatron: boolean
    refusal: Refusal | null
  }[]
  renew: {
    name: string
    loan: { dueDate: string; returnDate: string | null; renewalCount: number; loanPeriodDays: number; maxRenewals: number }
    patron: Patron
    reservationWaiting: boolean
    dueDate?: string
    refusal?: Refusal
  }[]
}

// without fines in the vector: none, and the threshold of 5 TL
const standing = (p: Patron): PatronStanding => ({ name: 'Mehmet Kaya', unpaidFines: 0, blockingThreshold: 5, ...p })

describe('due date (FR-27) – shared vectors', () => {
  for (const c of vectors.dueDate) {
    it(c.name, () => expect(dueDate(c.loanDate, c.loanPeriodDays)).toBe(c.dueDate))
  }
})

describe('overdue loans – shared vectors', () => {
  for (const c of vectors.overdue) {
    it(c.name, () => {
      const loan = { dueDate: c.dueDate, returnDate: null }
      expect(isOverdue(loan, c.today)).toBe(c.overdue)
      expect(daysLate(loan, c.today)).toBe(c.daysLate)
    })
  }
})

describe('lending (FR-28, UC-7 step 3) – shared vectors', () => {
  for (const c of vectors.lend) {
    it(c.name, () => {
      expect(lendRefusal(standing(c.patron), c.borrowingLimit, c.copyStatus, c.heldForPatron)).toEqual(c.refusal)
    })
  }
})

describe('renewing (FR-32, FR-33) – shared vectors', () => {
  for (const c of vectors.renew) {
    it(c.name, () => {
      const { loanPeriodDays, maxRenewals, ...loan } = c.loan
      const result = renew({ ...loan, terms: { loanPeriodDays, maxRenewals } }, standing(c.patron), c.reservationWaiting)
      if (c.dueDate) expect(result).toEqual({ dueDate: c.dueDate })
      else expect(result).toEqual({ refusal: c.refusal })
    })
  }
})

describe('standing of a patron (decision 6)', () => {
  it('counts only active loans; an overdue one blocks', () => {
    const loans = [
      { dueDate: '2026-11-15', returnDate: null },
      { dueDate: '2026-11-20', returnDate: null },
      { dueDate: '2026-11-01', returnDate: '2026-11-03' },
    ]
    const mehmet = { name: 'Mehmet Kaya', status: 'ACTIVE' as const }
    expect(standingOf(mehmet, loans, '2026-11-15')).toMatchObject({ activeLoans: 2, overdueLoans: 0 })
    expect(standingOf(mehmet, loans, '2026-11-16')).toMatchObject({ activeLoans: 2, overdueLoans: 1 })
  })

  it('describes the due date', () => {
    const loan = { dueDate: '2026-11-15', returnDate: null }
    expect(dueText(loan, '2026-11-13')).toBe('due in 2 days')
    expect(dueText(loan, '2026-11-14')).toBe('due tomorrow')
    expect(dueText(loan, '2026-11-15')).toBe('due today')
    expect(dueText(loan, '2026-11-16')).toBe('1 day overdue')
    expect(dueText(loan, '2026-11-19')).toBe('4 days overdue')
  })
})
