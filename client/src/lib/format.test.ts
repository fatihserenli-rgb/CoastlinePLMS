import { describe, expect, it } from 'vitest'
import { formatAmount, formatDate, formatDateTime } from './format'

describe('formats of NFR-4', () => {
  it('writes dates as DD.MM.YYYY', () => {
    expect(formatDate(new Date(2026, 10, 1))).toBe('01.11.2026')
    expect(formatDate(new Date(2026, 0, 31))).toBe('31.01.2026')
  })

  it('writes date and time as DD.MM.YYYY HH:mm', () => {
    expect(formatDateTime(new Date(2026, 10, 15, 9, 5))).toBe('15.11.2026 09:05')
  })

  it('writes amounts in Turkish lira', () => {
    expect(formatAmount(6)).toBe('6,00 TL')
    expect(formatAmount(12.5)).toBe('12,50 TL')
  })
})
