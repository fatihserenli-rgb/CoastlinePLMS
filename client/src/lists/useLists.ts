import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../sync/db'
import type { CustomList } from './types'

/** All custom lists of the library, by name. */
export function useLists(): CustomList[] | undefined {
  return useLiveQuery(async () => (await db.lists.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'tr')), [])
}

/** One list; null if it does not exist (any more). */
export function useList(id: string | undefined): CustomList | null | undefined {
  return useLiveQuery(async () => (id ? ((await db.lists.get(id)) ?? null) : null), [id])
}

/** The lists that contain the item (FR-56: an item may be in several). */
export async function listsWith(mediaItemId: string): Promise<CustomList[]> {
  return (await db.lists.toArray()).filter((l) => l.entries.some((e) => e.mediaItemId === mediaItemId))
}
