import { useLiveQuery } from 'dexie-react-hooks'
import { copyNumbers } from '../loans/useLoans'
import type { NextHold } from '../sync/commands'
import { db, type PlmsDatabase } from '../sync/db'
import type { PatronStatus } from '../patrons/types'
import { holdExpiry, isOpen, positionIn, queueOf } from './reservationRules'
import type { Reservation } from './types'

/** A reservation with what the screens show about it. */
export interface ReservationRow {
  reservation: Reservation
  title: string
  patronName: string
  patronStatus: PatronStatus | null
  /** FR-36: number in the queue of the item (1 = next), 0 if not waiting */
  position: number
  /** while Ready: the number of the held copy */
  copyNumber: number | null
}

export async function reservationRows(d: PlmsDatabase, reservations: Reservation[]): Promise<ReservationRow[]> {
  const itemIds = [...new Set(reservations.map((r) => r.mediaItemId))]
  const [items, patrons, numbers, ofItems] = await Promise.all([
    d.items.bulkGet(itemIds),
    d.patrons.bulkGet([...new Set(reservations.map((r) => r.patronId))]),
    copyNumbers(d, itemIds),
    d.reservations.where('mediaItemId').anyOf(itemIds).toArray(),
  ])
  const item = new Map(items.filter((i) => i).map((i) => [i!.id, i!]))
  const patron = new Map(patrons.filter((p) => p).map((p) => [p!.id, p!]))
  const queues = new Map<string, Reservation[]>()
  for (const id of itemIds) queues.set(id, queueOf(ofItems.filter((r) => r.mediaItemId === id)))
  return reservations.map((r) => ({
    reservation: r,
    title: item.get(r.mediaItemId)?.title ?? '(removed item)',
    patronName: patron.get(r.patronId)?.name ?? '(unknown patron)',
    patronStatus: patron.get(r.patronId)?.status ?? null,
    position: positionIn(queues.get(r.mediaItemId) ?? [], r.id),
    copyNumber: r.copyId ? (numbers.get(r.copyId) ?? null) : null,
  }))
}

const STATUS_ORDER = { READY: 0, WAITING: 1, FULFILLED: 2, EXPIRED: 2, CANCELLED: 2 } as const

/** Ready first (by hold expiry), then the queue in order, then the history (newest first). */
export function byQueue(a: ReservationRow, b: ReservationRow): number {
  const ra = a.reservation
  const rb = b.reservation
  const s = STATUS_ORDER[ra.status] - STATUS_ORDER[rb.status]
  if (s) return s
  if (ra.status === 'READY') return (ra.holdExpiryDate ?? '').localeCompare(rb.holdExpiryDate ?? '')
  if (ra.status === 'WAITING')
    return a.title.localeCompare(b.title) || a.position - b.position
  return (rb.closedDate ?? '').localeCompare(ra.closedDate ?? '') || rb.requestDate.localeCompare(ra.requestDate)
}

export function useAllReservationRows(): ReservationRow[] | undefined {
  return useLiveQuery(async () => (await reservationRows(db, await db.reservations.toArray())).sort(byQueue), [])
}

/** The reservations of an item: the queue and the history (UC-11, FR-36). */
export function useItemReservationRows(itemId: string | undefined): ReservationRow[] | undefined {
  return useLiveQuery(async () => {
    if (!itemId) return []
    return (await reservationRows(db, await db.reservations.where('mediaItemId').equals(itemId).toArray())).sort(byQueue)
  }, [itemId])
}

export function usePatronReservationRows(patronId: string | undefined): ReservationRow[] | undefined {
  return useLiveQuery(async () => {
    if (!patronId) return []
    return (await reservationRows(db, await db.reservations.where('patronId').equals(patronId).toArray())).sort(byQueue)
  }, [patronId])
}

/** The Waiting or Ready reservation of a patron for an item (FR-37), if any. */
export async function openReservationOf(patronId: string, mediaItemId: string): Promise<Reservation | undefined> {
  return (await db.reservations.where('patronId').equals(patronId).toArray()).find(
    (r) => r.mediaItemId === mediaItemId && isOpen(r),
  )
}

/** The queue of an item on this device (FR-36). */
export async function queueOfItem(mediaItemId: string): Promise<Reservation[]> {
  return queueOf(await db.reservations.where('mediaItemId').equals(mediaItemId).toArray())
}

/**
 * FR-31, FR-38: the reservation that becomes Ready when a copy of the item becomes free on {@code today} – the first
 * in the queue, held for the hold period of the policy. {@code except}: a reservation that leaves the queue now.
 */
export async function nextHold(mediaItemId: string, today: string, except?: string): Promise<NextHold | null> {
  const first = (await queueOfItem(mediaItemId)).find((r) => r.id !== except)
  if (!first) return null
  const policy = await db.policy.toCollection().first()
  return { reservationId: first.id, holdExpiryDate: holdExpiry(today, policy?.holdPeriodDays ?? 3) }
}

/** The Ready reservation for which a copy is held (FR-28: the copy can only be lent to its patron). */
export async function holdOfCopy(copyId: string): Promise<Reservation | undefined> {
  return (await db.reservations.where('copyId').equals(copyId).toArray()).find((r) => r.status === 'READY')
}
