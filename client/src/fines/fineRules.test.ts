import { describe, expect, it } from 'vitest'
import shared from '../../../rules/fine-rules.json'
import type { FineStatus } from './types'
import { afterPayment, daysCharged, lateFine, paymentRefusal, replacementRefusal, unpaidTotal, waiverRefusal } from './fineRules'

// the vectors shared with the server (server: FineRulesTest)
interface Refusal {
  code: string
  message: string
  hint: string
}
interface FineState {
  amount: number
  outstandingAmount: number
  status: FineStatus
}
const vectors = shared as unknown as {
  lateFine: {
    name: string
    dueDate: string
    returnDate: string
    dailyFineRate: number
    gracePeriodDays: number
    maxFinePerLoan: number
    daysCharged: number
    amount: number
  }[]
  payment: {
    name: string
    fine: FineState
    pay: number
    result?: { outstandingAmount: number; status: FineStatus }
    refusal?: Refusal
  }[]
  waiver: { name: string; fine: FineState; reason: string; result?: { reason: string }; refusal?: Refusal }[]
  replacement: { name: string; amount: number; result?: number; refusal?: Refusal }[]
}

describe('late fines (FR-41, UC-9) – shared vectors', () => {
  for (const c of vectors.lateFine) {
    it(c.name, () => {
      expect(daysCharged(c, c.dueDate, c.returnDate)).toBe(c.daysCharged)
      expect(lateFine(c, c.dueDate, c.returnDate)).toBe(c.amount)
    })
  }
})

describe('payments (FR-42, UC-12) – shared vectors', () => {
  for (const c of vectors.payment) {
    it(c.name, () => {
      const refusal = paymentRefusal(c.fine, c.pay)
      if (c.refusal) {
        expect(refusal).toEqual(c.refusal)
      } else {
        expect(refusal).toBeNull()
        expect(afterPayment(c.fine, c.pay)).toEqual(c.result)
      }
    })
  }
})

describe('waivers (FR-43, UC-12 2b) – shared vectors', () => {
  for (const c of vectors.waiver) {
    it(c.name, () => {
      const refusal = waiverRefusal(c.fine, c.reason)
      if (c.refusal) expect(refusal).toEqual(c.refusal)
      else {
        expect(refusal).toBeNull()
        expect(c.reason.trim()).toBe(c.result!.reason)
      }
    })
  }
})

describe('replacement fines (FR-45) – shared vectors', () => {
  for (const c of vectors.replacement) {
    it(c.name, () => {
      if (c.refusal) expect(replacementRefusal(c.amount)).toEqual(c.refusal)
      else expect(replacementRefusal(c.amount)).toBeNull()
    })
  }
})

describe('unpaid total (FR-44, decision 6)', () => {
  it('counts the rest of partly paid fines, not paid or waived ones, in exact cents', () => {
    expect(
      unpaidTotal([
        { status: 'UNPAID', outstandingAmount: 0.1 },
        { status: 'PARTIALLY_PAID', outstandingAmount: 0.2 },
        { status: 'PAID', outstandingAmount: 0 },
        { status: 'WAIVED', outstandingAmount: 6 },
      ]),
    ).toBe(0.3)
  })
})
