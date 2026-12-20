import { useLiveQuery } from 'dexie-react-hooks'
import { copyNumbers } from '../loans/useLoans'
import { db, type PlmsDatabase } from '../sync/db'
import type { Fine } from './types'

/** A fine with what the screens show about it. */
export interface FineRow {
  fine: Fine
  patronName: string
  /** the item of the loan, if known */
  title: string | null
  mediaItemId: string | null
  copyNumber: number | null
}

export async function fineRows(d: PlmsDatabase, fines: Fine[]): Promise<FineRow[]> {
  const loans = await d.loans.bulkGet([...new Set(fines.map((f) => f.loanId).filter((id): id is string => !!id))])
  const loan = new Map(loans.filter((l) => l).map((l) => [l!.id, l!]))
  const itemIds = [...new Set([...loan.values()].map((l) => l.mediaItemId))]
  const [items, patrons, numbers] = await Promise.all([
    d.items.bulkGet(itemIds),
    d.patrons.bulkGet([...new Set(fines.map((f) => f.patronId))]),
    copyNumbers(d, itemIds),
  ])
  const item = new Map(items.filter((i) => i).map((i) => [i!.id, i!]))
  const patron = new Map(patrons.filter((p) => p).map((p) => [p!.id, p!]))
  return fines.map((f) => {
    const l = f.loanId ? loan.get(f.loanId) : undefined
    return {
      fine: f,
      patronName: patron.get(f.patronId)?.name ?? '(unknown patron)',
      title: l ? (item.get(l.mediaItemId)?.title ?? '(removed item)') : null,
      mediaItemId: l?.mediaItemId ?? null,
      copyNumber: l ? (numbers.get(l.copyId) ?? null) : null,
    }
  })
}

const open = (f: Fine) => f.status === 'UNPAID' || f.status === 'PARTIALLY_PAID'

/** Open fines first (oldest first), then the closed ones (newest first). */
export function byOpen(a: FineRow, b: FineRow): number {
  const oa = open(a.fine)
  const ob = open(b.fine)
  if (oa !== ob) return oa ? -1 : 1
  if (oa) return a.fine.issueDate.localeCompare(b.fine.issueDate) || a.patronName.localeCompare(b.patronName)
  return (b.fine.closedDate ?? '').localeCompare(a.fine.closedDate ?? '')
}

export function useAllFineRows(): FineRow[] | undefined {
  return useLiveQuery(async () => (await fineRows(db, await db.fines.toArray())).sort(byOpen), [])
}

export function usePatronFineRows(patronId: string | undefined): FineRow[] | undefined {
  return useLiveQuery(async () => {
    if (!patronId) return []
    return (await fineRows(db, await db.fines.where('patronId').equals(patronId).toArray())).sort(byOpen)
  }, [patronId])
}

/** "Late return of Dune (copy 1)" */
export function fineLabel(r: FineRow): string {
  const what = r.fine.kind === 'LATE_RETURN' ? 'Late return' : 'Replacement'
  if (!r.title) return what
  return `${what} of ${r.title}${r.copyNumber ? ` (copy ${r.copyNumber})` : ''}`
}
