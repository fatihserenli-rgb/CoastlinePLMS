/** Fines as the server sends them (server: FineView). Amounts in TL. */

export type FineKind = 'LATE_RETURN' | 'REPLACEMENT'
export type FineStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'WAIVED'

export interface Payment {
  id: string
  date: string // YYYY-MM-DD
  amount: number
}

export interface Fine {
  id: string
  patronId: string
  loanId: string | null
  kind: FineKind
  amount: number
  outstandingAmount: number
  issueDate: string
  status: FineStatus
  waiverReason: string | null
  /** the day of the last payment or of the waiver */
  closedDate: string | null
  payments: Payment[]
  createdAt: string
  updatedAt: string
  version: number
}

export const FINE_KIND_LABEL: Record<FineKind, string> = {
  LATE_RETURN: 'Late return',
  REPLACEMENT: 'Replacement',
}

export const FINE_STATUS_LABEL: Record<FineStatus, string> = {
  UNPAID: 'Unpaid',
  PARTIALLY_PAID: 'Partly paid',
  PAID: 'Paid',
  WAIVED: 'Waived',
}

export const FINE_STATUS_COLOR: Record<FineStatus, string> = {
  UNPAID: 'red',
  PARTIALLY_PAID: 'orange',
  PAID: 'teal',
  WAIVED: 'gray',
}
