import { useLiveQuery } from 'dexie-react-hooks'
import { fold } from '../catalog/search'
import { db } from '../sync/db'
import type { Patron } from './types'

/** All patrons of the local copy, sorted by name. */
export function usePatrons(): Patron[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.patrons.toArray()
    return all.sort((a, b) => a.name.localeCompare(b.name, 'tr', { sensitivity: 'base' }))
  }, [])
}

export function usePatron(id: string | undefined): Patron | null | undefined {
  // undefined: still loading, null: not known
  return useLiveQuery(async () => (id ? ((await db.patrons.get(id)) ?? null) : null), [id])
}

/** Search in name, e-mail address and phone number; case and Turkish letters do not matter. */
export function matchesPatron(p: Patron, query: string): boolean {
  const q = fold(query.trim())
  if (!q) return true
  const digits = query.replace(/\D/g, '')
  return (
    fold(p.name).includes(q) ||
    (p.email ?? '').includes(q) ||
    (digits.length >= 3 && (p.phone ?? '').replace(/\D/g, '').includes(digits))
  )
}
