import { useLiveQuery } from 'dexie-react-hooks'
import type { MediaKind } from '../catalog/types'
import { db, type PlmsDatabase } from '../sync/db'
import type { PatronStatus } from '../patrons/types'
import { finesAboveThreshold, isActive, isOverdue, standingOf, type PatronStanding } from './loanRules'
import { unpaidTotal } from '../fines/fineRules'
import type { Fine } from '../fines/types'
import type { Loan } from './types'

/** A loan with what the screens show about it. */
export interface LoanRow {
  loan: Loan
  title: string
  kind: MediaKind | null
  /** number of the copy as on the page of the item (order of addition); null if the copy was removed */
  copyNumber: number | null
  patronName: string
  patronStatus: PatronStatus | null
}

/** Copy numbers as shown on the page of an item: 1, 2, … in the order in which the copies were added. */
export async function copyNumbers(d: PlmsDatabase, itemIds: string[]): Promise<Map<string, number>> {
  const numbers = new Map<string, number>()
  const copies = await d.copies.where('mediaItemId').anyOf([...new Set(itemIds)]).toArray()
  const byItem = new Map<string, typeof copies>()
  for (const c of copies) byItem.set(c.mediaItemId, [...(byItem.get(c.mediaItemId) ?? []), c])
  for (const list of byItem.values()) {
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach((c, i) => numbers.set(c.id, i + 1))
  }
  return numbers
}

export async function loanRows(d: PlmsDatabase, loans: Loan[]): Promise<LoanRow[]> {
  const [items, patrons, numbers] = await Promise.all([
    d.items.bulkGet([...new Set(loans.map((l) => l.mediaItemId))]),
    d.patrons.bulkGet([...new Set(loans.map((l) => l.patronId))]),
    copyNumbers(
      d,
      loans.map((l) => l.mediaItemId),
    ),
  ])
  const item = new Map(items.filter((i) => i).map((i) => [i!.id, i!]))
  const patron = new Map(patrons.filter((p) => p).map((p) => [p!.id, p!]))
  return loans.map((loan) => ({
    loan,
    title: item.get(loan.mediaItemId)?.title ?? '(removed item)',
    kind: item.get(loan.mediaItemId)?.kind ?? null,
    copyNumber: numbers.get(loan.copyId) ?? null,
    patronName: patron.get(loan.patronId)?.name ?? '(unknown patron)',
    patronStatus: patron.get(loan.patronId)?.status ?? null,
  }))
}

/** "Dune (copy 1)" */
export const copyLabel = (r: Pick<LoanRow, 'title' | 'copyNumber'>) =>
  r.copyNumber ? `${r.title} (copy ${r.copyNumber})` : r.title

/** Active loans first (by due date), then the closed ones (newest return first). */
export function byDueDate(a: LoanRow, b: LoanRow): number {
  const ax = isActive(a.loan)
  const bx = isActive(b.loan)
  if (ax !== bx) return ax ? -1 : 1
  if (ax) return a.loan.dueDate.localeCompare(b.loan.dueDate) || a.title.localeCompare(b.title)
  return (b.loan.returnDate ?? '').localeCompare(a.loan.returnDate ?? '') || b.loan.loanDate.localeCompare(a.loan.loanDate)
}

/** All loans of the library (the Loans view). */
export function useAllLoanRows(): LoanRow[] | undefined {
  return useLiveQuery(async () => (await loanRows(db, await db.loans.toArray())).sort(byDueDate), [])
}

/** The loans of a patron, active ones first (FR-35: the history of the patron). */
export function usePatronLoanRows(patronId: string | undefined): LoanRow[] | undefined {
  return useLiveQuery(async () => {
    if (!patronId) return []
    return (await loanRows(db, await db.loans.where('patronId').equals(patronId).toArray())).sort(byDueDate)
  }, [patronId])
}

/** The loans of a media item (FR-20: current borrowers and loan history). */
export function useItemLoanRows(itemId: string | undefined): LoanRow[] | undefined {
  return useLiveQuery(async () => {
    if (!itemId) return []
    return (await loanRows(db, await db.loans.where('mediaItemId').equals(itemId).toArray())).sort(byDueDate)
  }, [itemId])
}

/** The active loans of a patron (for the eligibility check of UC-7 step 3). */
export async function activeLoansOf(patronId: string): Promise<Loan[]> {
  return (await db.loans.where('patronId').equals(patronId).toArray()).filter(isActive)
}

/** The fines part of the standing of a patron: what they still owe and the threshold of the policy (FR-44). */
export async function fineStandingOf(patronId: string) {
  const [fines, policy] = await Promise.all([
    db.fines.where('patronId').equals(patronId).toArray(),
    db.policy.toCollection().first(),
  ])
  return { unpaidFines: unpaidTotal(fines), blockingThreshold: policy?.blockingThreshold ?? Infinity }
}

/** Everything the rules need to know about a patron on {@code today} (UC-7 step 3, UC-10). */
export async function standingFor(
  patron: { id: string; name: string; status: PatronStatus },
  today: string,
): Promise<PatronStanding> {
  const [loans, fines] = await Promise.all([activeLoansOf(patron.id), fineStandingOf(patron.id)])
  return standingOf(patron, loans, today, fines)
}

/** Patrons with an overdue loan or unpaid fines above the threshold, i.e. Blocked (FR-44, decision 6). */
export function useBlockedPatronIds(today: string): Set<string> {
  return useLiveQuery(
    async () => {
      const ids = new Set<string>()
      await db.loans.each((l) => {
        if (isOverdue(l, today)) ids.add(l.patronId)
      })
      const threshold = (await db.policy.toCollection().first())?.blockingThreshold ?? Infinity
      const byPatron = new Map<string, { status: Fine['status']; outstandingAmount: number }[]>()
      await db.fines.each((f) => byPatron.set(f.patronId, [...(byPatron.get(f.patronId) ?? []), f]))
      for (const [patronId, fines] of byPatron) {
        if (finesAboveThreshold({ unpaidFines: unpaidTotal(fines), blockingThreshold: threshold })) ids.add(patronId)
      }
      return ids
    },
    [today],
    new Set<string>(),
  )
}
