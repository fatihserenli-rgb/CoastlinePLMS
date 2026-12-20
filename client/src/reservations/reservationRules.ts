/**
 * Reservation rules on the device – the mirror of server/domain/reservation/ReservationRules.java (FR-36 – FR-40,
 * UC-11). Both are tested with rules/reservation-rules.json (NFR-12).
 */
import { addDays, type LoanRefusal } from '../loans/loanRules'
import type { PatronStatus } from '../patrons/types'
import type { Reservation, ReservationStatus } from './types'

export interface ReserveRequest {
  patronName: string
  patronStatus: PatronStatus
  title: string
  copyAvailable: boolean
  patronHasLoan: boolean
  /** the Waiting or Ready reservation of the patron for the item, if any */
  openReservation: ReservationStatus | null
  queuePosition: number
}

const refused = (message: string, hint: string): LoanRefusal => ({ code: 'RESERVATION_NOT_ALLOWED', message, hint })

/** FR-37, UC-11 step 2: null if the patron may reserve the item, otherwise the reason. */
export function reserveRefusal(r: ReserveRequest): LoanRefusal | null {
  if (r.patronStatus === 'DEACTIVATED')
    return { code: 'NOT_ALLOWED', message: `${r.patronName} is deactivated and cannot reserve.`, hint: 'Reactivate the patron first.' }
  if (r.patronHasLoan)
    return refused(`${r.patronName} already has “${r.title}” on loan.`, 'A patron cannot reserve an item they have borrowed.')
  if (r.openReservation === 'READY')
    return refused(`A copy of “${r.title}” is already held for ${r.patronName}.`, `Lend the held copy to ${r.patronName}.`)
  if (r.openReservation === 'WAITING')
    return refused(
      `${r.patronName} has already reserved “${r.title}” (number ${r.queuePosition} in the queue).`,
      'Open the item to see its reservation queue.',
    )
  if (r.copyAvailable)
    return refused(`A copy of “${r.title}” is available.`, `Lend the available copy to ${r.patronName} instead.`)
  return null
}

/** FR-38: the copy is held until today plus the hold period. */
export const holdExpiry = (today: string, holdPeriodDays: number) => addDays(today, holdPeriodDays)

/** FR-39: the hold has expired the day after the hold expiry date. */
export const holdExpired = (r: Pick<Reservation, 'status' | 'holdExpiryDate'>, today: string) =>
  r.status === 'READY' && !!r.holdExpiryDate && today > r.holdExpiryDate

export const isOpen = (r: Pick<Reservation, 'status'>) => r.status === 'WAITING' || r.status === 'READY'

/**
 * The reservation queue of an item (FR-36): its Waiting reservations, first come first. Equal times: the one the
 * server received first (a reservation not sent yet comes last).
 */
export function queueOf<T extends Pick<Reservation, 'status' | 'requestedAt' | 'version'>>(reservations: T[]): T[] {
  const order = (v: number) => (v === 0 ? Number.MAX_SAFE_INTEGER : v)
  return reservations
    .filter((r) => r.status === 'WAITING')
    .sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt) || order(a.version) - order(b.version))
}

/** FR-36: the number in the queue (1 = next); 0 if not waiting. */
export function positionIn(queue: Pick<Reservation, 'id'>[], id: string): number {
  return queue.findIndex((r) => r.id === id) + 1
}
