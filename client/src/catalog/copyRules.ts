/**
 * Life cycle rules of a copy on the device – the mirror of server/domain/catalog/CopyRules.java.
 * Each function returns null if the action is allowed, otherwise the reason and the next step (NFR-2).
 */
import type { Copy, MediaItem } from './types'

export interface Refusal {
  message: string
  hint: string
}

/** FR-16, FR-17 */
export function whyNotRemovable(copy: Copy): Refusal | null {
  if (copy.status === 'ON_LOAN')
    return { message: 'The copy is on loan and cannot be removed.', hint: 'Record the return of the copy first.' }
  if (copy.status === 'HELD')
    return {
      message: 'The copy is held for a reservation and cannot be removed.',
      hint: 'Lend the copy to the waiting patron or cancel the reservation first.',
    }
  return null
}

/** FR-16, FR-17; open reservations (step 8) keep the item as well */
export function whyItemNotRemovable(item: MediaItem, copies: Copy[], openReservations = 0): Refusal | null {
  if (copies.some((c) => c.status === 'ON_LOAN'))
    return {
      message: `“${item.title}” has a copy on loan and cannot be removed.`,
      hint: 'Record the return of the copy first.',
    }
  if (copies.some((c) => c.status === 'HELD'))
    return {
      message: `“${item.title}” has a copy held for a reservation and cannot be removed.`,
      hint: 'Lend the copy to the waiting patron or cancel the reservation first.',
    }
  if (openReservations > 0)
    return {
      message: `“${item.title}” has ${openReservations} open reservation${openReservations === 1 ? '' : 's'} and cannot be removed.`,
      hint: 'Cancel the reservations first.',
    }
  return null
}

/** FR-34 */
export function whyNotLosable(copy: Copy): Refusal | null {
  if (copy.status === 'LOST') return { message: 'The copy is already recorded as lost.', hint: 'Mark it as found if it is back.' }
  if (copy.status === 'ON_LOAN')
    return { message: 'The copy is on loan.', hint: 'Record the loss when the loan ends (Return copy → lost).' }
  if (copy.status === 'HELD')
    return { message: 'The copy is held for a reservation.', hint: 'Cancel the reservation first, or lend the copy.' }
  return null
}
