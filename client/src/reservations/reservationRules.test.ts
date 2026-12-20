import { describe, expect, it } from 'vitest'
import shared from '../../../rules/reservation-rules.json'
import type { PatronStatus } from '../patrons/types'
import { holdExpired, holdExpiry, positionIn, queueOf, reserveRefusal } from './reservationRules'
import type { ReservationStatus } from './types'

// the vectors shared with the server (server: ReservationRulesTest)
const vectors = shared as unknown as {
  reserve: {
    name: string
    patronStatus: PatronStatus
    copyAvailable: boolean
    patronHasLoan: boolean
    openReservation: ReservationStatus | null
    queuePosition: number
    refusal: { code: string; message: string; hint: string } | null
  }[]
  holdExpiry: { name: string; today: string; holdPeriodDays: number; holdExpiryDate: string }[]
  expired: { name: string; holdExpiryDate: string; today: string; expired: boolean }[]
}

describe('reserving (FR-36, FR-37, UC-11 step 2) – shared vectors', () => {
  for (const c of vectors.reserve) {
    it(c.name, () => {
      expect(
        reserveRefusal({
          patronName: 'Zeynep Arslan',
          patronStatus: c.patronStatus,
          title: 'Dune',
          copyAvailable: c.copyAvailable,
          patronHasLoan: c.patronHasLoan,
          openReservation: c.openReservation,
          queuePosition: c.queuePosition,
        }),
      ).toEqual(c.refusal)
    })
  }
})

describe('holds (FR-38, FR-39) – shared vectors', () => {
  for (const c of vectors.holdExpiry) {
    it(c.name, () => expect(holdExpiry(c.today, c.holdPeriodDays)).toBe(c.holdExpiryDate))
  }
  for (const c of vectors.expired) {
    it(c.name, () => expect(holdExpired({ status: 'READY', holdExpiryDate: c.holdExpiryDate }, c.today)).toBe(c.expired))
  }
})

describe('the queue (FR-36, FR-40)', () => {
  const r = (id: string, requestedAt: string, version: number, status: ReservationStatus = 'WAITING') => ({
    id,
    requestedAt,
    version,
    status,
  })

  it('is first come, first served; only Waiting reservations count', () => {
    const queue = queueOf([
      r('ali', '2026-11-09T10:00:00Z', 7),
      r('zeynep', '2026-11-08T10:00:00Z', 5),
      r('elif', '2026-11-07T10:00:00Z', 3, 'READY'),
      r('can', '2026-11-06T10:00:00Z', 2, 'CANCELLED'),
    ])
    expect(queue.map((x) => x.id)).toEqual(['zeynep', 'ali'])
    expect(positionIn(queue, 'ali')).toBe(2)
    expect(positionIn(queue, 'elif')).toBe(0)
  })

  it('moves the following patrons up when one is cancelled', () => {
    const all = [r('zeynep', '2026-11-08T10:00:00Z', 5), r('ali', '2026-11-09T10:00:00Z', 7), r('elif', '2026-11-10T10:00:00Z', 9)]
    expect(positionIn(queueOf(all), 'elif')).toBe(3)
    all[0] = { ...all[0], status: 'CANCELLED' }
    expect(positionIn(queueOf(all), 'ali')).toBe(1)
    expect(positionIn(queueOf(all), 'elif')).toBe(2)
  })

  it('orders equal times by the order the server received them; unsent ones last', () => {
    const queue = queueOf([r('new', '2026-11-08T10:00:00Z', 0), r('b', '2026-11-08T10:00:00Z', 9), r('a', '2026-11-08T10:00:00Z', 4)])
    expect(queue.map((x) => x.id)).toEqual(['a', 'b', 'new'])
  })
})
