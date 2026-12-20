import { useLiveQuery } from 'dexie-react-hooks'
import type { Copy, MediaItem } from '../catalog/types'
import type { Fine } from '../fines/types'
import type { Loan } from '../loans/types'
import { copyNumbers } from '../loans/useLoans'
import type { Patron } from '../patrons/types'
import type { Progress } from '../progress/types'
import type { Reservation } from '../reservations/types'
import { db } from '../sync/db'

/** All library data on this device, with lookups by id – the input of the reports (UC-17). */
export interface LibraryData {
  items: MediaItem[]
  copies: Copy[]
  loans: Loan[]
  fines: Fine[]
  reservations: Reservation[]
  patrons: Patron[]
  /** reading and viewing progress (step 12) */
  progress: Progress[]
  item: Map<string, MediaItem>
  patron: Map<string, Patron>
  loan: Map<string, Loan>
  /** number of a copy as on the page of its item */
  copyNumber: Map<string, number>
}

export function useLibraryData(): LibraryData | undefined {
  return useLiveQuery(async () => {
    const [items, copies, loans, fines, reservations, patrons, progress] = await Promise.all([
      db.items.toArray(),
      db.copies.toArray(),
      db.loans.toArray(),
      db.fines.toArray(),
      db.reservations.toArray(),
      db.patrons.toArray(),
      db.progress.toArray(),
    ])
    const numbers = await copyNumbers(db, [...new Set(loans.map((l) => l.mediaItemId))])
    return {
      items,
      copies,
      loans,
      fines,
      reservations,
      patrons,
      progress,
      item: new Map(items.map((i) => [i.id, i])),
      patron: new Map(patrons.map((p) => [p.id, p])),
      loan: new Map(loans.map((l) => [l.id, l])),
      copyNumber: numbers,
    }
  }, [])
}

/** "Dune (copy 1)" for a loan. */
export function loanLabel(d: LibraryData, l: Pick<Loan, 'mediaItemId' | 'copyId'>): string {
  const title = d.item.get(l.mediaItemId)?.title ?? '(removed item)'
  const n = d.copyNumber.get(l.copyId)
  return n ? `${title} (copy ${n})` : title
}

/** "Late return of Dune (copy 1)" for a fine. */
export function fineText(d: LibraryData, f: Pick<Fine, 'kind' | 'loanId'>): string {
  const what = f.kind === 'LATE_RETURN' ? 'Late return' : 'Replacement'
  const l = f.loanId ? d.loan.get(f.loanId) : undefined
  return l ? `${what} of ${loanLabel(d, l)}` : what
}

export const patronName = (d: LibraryData, id: string) => d.patron.get(id)?.name ?? '(unknown patron)'
