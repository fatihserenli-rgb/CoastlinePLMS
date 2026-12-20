/** Patrons as the server sends them (server: PatronView). */

/** Stored status; Blocked follows from overdue loans and unpaid fines (step 8) and is not stored. */
export type PatronStatus = 'ACTIVE' | 'DEACTIVATED'

/** The details the librarian enters (FR-4, FR-5). */
export interface PatronData {
  name: string
  email: string | null
  phone: string | null
}

export interface Patron extends PatronData {
  id: string
  status: PatronStatus
  registrationDate: string // YYYY-MM-DD
  createdAt: string
  updatedAt: string
  version: number
}

export const PATRON_STATUS_LABEL: Record<PatronStatus, string> = { ACTIVE: 'Active', DEACTIVATED: 'Deactivated' }
export const PATRON_STATUS_COLOR: Record<PatronStatus, string> = { ACTIVE: 'teal', DEACTIVATED: 'gray' }
