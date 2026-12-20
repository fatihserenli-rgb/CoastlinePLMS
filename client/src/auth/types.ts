/** Answer of GET /api/auth/me. */
export interface Me {
  user: { id: string; name: string; email: string }
  library: { id: string; name: string }
  session: { id: string; deviceName: string }
  /** FR-8: a patron sees only the own account (step 15); missing in sessions cached before step 15 = librarian */
  role?: 'LIBRARIAN' | 'PATRON'
  patron?: { id: string } | null
}

export const isPatron = (me: Me) => me.role === 'PATRON'

/** The rules of the library (FR-65), amounts in TL. */
export interface LibraryPolicy {
  loanPeriodDays: number
  maxRenewals: number
  borrowingLimit: number
  dailyFineRate: number
  gracePeriodDays: number
  maxFinePerLoan: number
  blockingThreshold: number
  holdPeriodDays: number
  reminderDays: number
  readingReminderDays: number
}

export interface LibraryInfo {
  id: string
  name: string
  policy: LibraryPolicy
}
