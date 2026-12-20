import { describe, expect, it } from 'vitest'
import { cleanPatron, deactivationRefusal, validatePatron } from './patronRules'

describe('patron rules (FR-4, FR-7) – the same texts as the server', () => {
  it('checks name and contact details', () => {
    expect(validatePatron({ name: 'Mehmet', email: 'mehmet@example.com', phone: null })).toEqual({})
    expect(validatePatron({ name: ' ', email: 'a@b.co', phone: null }).name).toBe('The name is missing.')
    expect(validatePatron({ name: 'Elif', email: 'elif@', phone: null }).email).toBe('"elif@" is not a valid e-mail address.')
    expect(validatePatron({ name: 'Elif', email: null, phone: '12-34' }).phone).toBe('"12-34" is not a valid phone number.')
    expect(validatePatron({ name: 'Elif', email: null, phone: '+90 (532) 123 45 67' })).toEqual({})
  })

  it('cleans like the server', () => {
    expect(cleanPatron({ name: ' Zeynep ', email: ' Zeynep@Example.COM ', phone: ' ' })).toEqual({
      name: 'Zeynep',
      email: 'zeynep@example.com',
      phone: null,
    })
  })

  it('lists what prevents a deactivation', () => {
    expect(deactivationRefusal('Mehmet', { loans: [], fines: [] })).toBeNull()
    expect(deactivationRefusal('Mehmet', { loans: ['Dune'], fines: ['6,00 TL', '2,00 TL'] })).toBe(
      'Mehmet cannot be deactivated: 1 active loan and 2 unpaid fines.',
    )
  })
})
