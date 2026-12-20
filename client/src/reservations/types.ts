/** Reservations as the server sends them (server: ReservationView). */

export type ReservationStatus = 'WAITING' | 'READY' | 'FULFILLED' | 'CANCELLED' | 'EXPIRED'

export interface Reservation {
  id: string
  mediaItemId: string
  patronId: string
  requestDate: string // YYYY-MM-DD
  /** the order of the queue (FR-36) */
  requestedAt: string
  status: ReservationStatus
  /** while Ready: the copy held for the patron */
  copyId: string | null
  holdExpiryDate: string | null
  /** the day it was fulfilled, cancelled or expired */
  closedDate: string | null
  createdAt: string
  updatedAt: string
  version: number
}

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  WAITING: 'Waiting',
  READY: 'Ready',
  FULFILLED: 'Fulfilled',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
}

export const RESERVATION_STATUS_COLOR: Record<ReservationStatus, string> = {
  WAITING: 'blue',
  READY: 'violet',
  FULFILLED: 'teal',
  CANCELLED: 'gray',
  EXPIRED: 'orange',
}
