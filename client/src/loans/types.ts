/** Loans as the server sends them (server: LoanView). */

/** The policy values a loan keeps from the moment it was created (roadmap decision 4, FR-65). */
export interface LoanTerms {
  loanPeriodDays: number
  maxRenewals: number
  dailyFineRate: number
  gracePeriodDays: number
  maxFinePerLoan: number
}

export interface Loan {
  id: string
  copyId: string
  mediaItemId: string
  patronId: string
  loanDate: string // YYYY-MM-DD
  dueDate: string
  /** null while the loan is active */
  returnDate: string | null
  renewalCount: number
  /** UC-8 1a: the copy was lost during the loan */
  lost: boolean
  terms: LoanTerms
  createdAt: string
  updatedAt: string
  version: number
}
