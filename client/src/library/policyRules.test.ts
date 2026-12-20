import { describe, expect, it } from 'vitest'
import shared from '../../../rules/policy-validation.json'
import { policyChanges, validatePolicy, type PolicyInput } from './policyRules'

// the vectors shared with the server (server: PolicyRulesTest)
const vectors = shared as unknown as {
  defaults: PolicyInput
  cases: { name: string; change: Partial<PolicyInput>; errors: Record<string, string> }[]
}

describe('policy validation (FR-65, UC-18 step 3) – shared vectors', () => {
  for (const c of vectors.cases) {
    it(c.name, () => {
      expect(validatePolicy({ ...vectors.defaults, ...c.change })).toEqual(c.errors)
    })
  }
})

describe('changed values', () => {
  it('lists only what changed', () => {
    const before = vectors.defaults as never
    expect(policyChanges(before, { ...vectors.defaults, loanPeriodDays: 21 } as never)).toEqual({ loanPeriodDays: 21 })
  })
})
