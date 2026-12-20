// Rows of a small library for screen tests (RAD scenarios: Dune, Mehmet, Zeynep …), stored as the server's version.
import type { Copy, MediaItem } from '../catalog/types'
import { emptyItemData } from '../catalog/types'
import type { Fine } from '../fines/types'
import { localToday, setClockOffset } from '../lib/clock'
import { addDays, daysBetween } from '../loans/loanRules'
import type { Loan } from '../loans/types'
import type { Patron } from '../patrons/types'
import type { Reservation } from '../reservations/types'
import { db, type StoredPolicy } from '../sync/db'

export const item = (id: string, title: string): MediaItem => ({
  ...emptyItemData('BOOK'),
  title,
  authors: ['Frank Herbert'],
  id,
  createdAt: '2026-10-01T09:00:00Z',
  updatedAt: '2026-10-01T09:00:00Z',
  version: 1,
})

export const copy = (id: string, mediaItemId: string, n: number, status: Copy['status'] = 'AVAILABLE'): Copy => ({
  id,
  mediaItemId,
  shelfLocation: 'A3',
  condition: 'GOOD',
  acquisitionDate: null,
  status,
  createdAt: `2026-10-0${n}T09:00:00Z`,
  updatedAt: '',
  version: 1,
})

export const patron = (id: string, name: string): Patron => ({
  id,
  name,
  email: `${id}@example.com`,
  phone: null,
  status: 'ACTIVE',
  registrationDate: '2026-10-01',
  createdAt: '2026-10-01T09:00:00Z',
  updatedAt: '',
  version: 1,
})

export const TERMS = { loanPeriodDays: 14, maxRenewals: 2, dailyFineRate: 2, gracePeriodDays: 1, maxFinePerLoan: 50 }

export const loan = (
  id: string,
  copyId: string,
  mediaItemId: string,
  patronId: string,
  loanDate: string,
  over: Partial<Loan> = {},
): Loan => ({
  id,
  copyId,
  mediaItemId,
  patronId,
  loanDate,
  dueDate: addDays(loanDate, 14),
  returnDate: null,
  renewalCount: 0,
  lost: false,
  terms: TERMS,
  createdAt: '2026-11-01T09:00:00Z',
  updatedAt: '',
  version: 1,
  ...over,
})

export const reservation = (
  id: string,
  mediaItemId: string,
  patronId: string,
  requestDate: string,
  over: Partial<Reservation> = {},
): Reservation => ({
  id,
  mediaItemId,
  patronId,
  requestDate,
  requestedAt: `${requestDate}T09:00:00Z`,
  status: 'WAITING',
  copyId: null,
  holdExpiryDate: null,
  closedDate: null,
  createdAt: `${requestDate}T09:00:00Z`,
  updatedAt: '',
  version: 10,
  ...over,
})

export const fine = (id: string, patronId: string, loanId: string, amount: number, over: Partial<Fine> = {}): Fine => ({
  id,
  patronId,
  loanId,
  kind: 'LATE_RETURN',
  amount,
  outstandingAmount: amount,
  issueDate: '2026-11-19',
  status: 'UNPAID',
  waiverReason: null,
  closedDate: null,
  payments: [],
  createdAt: '2026-11-19T09:00:00Z',
  updatedAt: '',
  version: 20,
  ...over,
})

/** The policy of the RAD scenarios (Section 3.4.1). */
export const POLICY: StoredPolicy = {
  id: 'l1',
  loanPeriodDays: 14,
  maxRenewals: 2,
  borrowingLimit: 5,
  dailyFineRate: 2,
  gracePeriodDays: 1,
  maxFinePerLoan: 50,
  blockingThreshold: 5,
  holdPeriodDays: 3,
  reminderDays: 2,
  readingReminderDays: 7,
}

/** Moves the developer clock of the device so that today is {@code date}. */
export async function goTo(date: string) {
  setClockOffset(0)
  const seconds = daysBetween(localToday(), date) * 86400
  await db.setMeta('clockOffset', seconds)
  setClockOffset(seconds)
}

/** Stores the rows as received from the server. */
export async function put(rows: {
  items?: MediaItem[]
  copies?: Copy[]
  patrons?: Patron[]
  loans?: Loan[]
  reservations?: Reservation[]
  fines?: Fine[]
}) {
  await Promise.all([
    db.items.bulkPut(rows.items ?? []),
    db.serverItems.bulkPut(rows.items ?? []),
    db.copies.bulkPut(rows.copies ?? []),
    db.serverCopies.bulkPut(rows.copies ?? []),
    db.patrons.bulkPut(rows.patrons ?? []),
    db.serverPatrons.bulkPut(rows.patrons ?? []),
    db.loans.bulkPut(rows.loans ?? []),
    db.serverLoans.bulkPut(rows.loans ?? []),
    db.reservations.bulkPut(rows.reservations ?? []),
    db.serverReservations.bulkPut(rows.reservations ?? []),
    db.fines.bulkPut(rows.fines ?? []),
    db.serverFines.bulkPut(rows.fines ?? []),
  ])
}

export async function setPolicy(policy: StoredPolicy = POLICY) {
  await db.policy.put(policy)
  await db.serverPolicy.put(policy)
}
