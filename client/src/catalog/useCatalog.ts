import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../sync/db'
import type { Copy, CopyEvent, MediaItem } from './types'

/** All media items of the local copy, sorted by title. */
export function useMediaItems(): MediaItem[] | undefined {
  return useLiveQuery(async () => {
    const items = await db.items.toArray()
    return items.sort((a, b) => a.title.localeCompare(b.title, 'tr', { sensitivity: 'base' }))
  }, [])
}

export interface CopyCounts {
  total: number
  available: number
  lost: number
}

/** Number of copies per media item (FR-46). */
export function useCopyCounts(): Map<string, CopyCounts> | undefined {
  return useLiveQuery(async () => {
    const counts = new Map<string, CopyCounts>()
    await db.copies.each((c) => {
      const n = counts.get(c.mediaItemId) ?? { total: 0, available: 0, lost: 0 }
      n.total++
      if (c.status === 'AVAILABLE') n.available++
      if (c.status === 'LOST') n.lost++
      counts.set(c.mediaItemId, n)
    })
    return counts
  }, [])
}

export function useMediaItem(id: string | undefined): MediaItem | null | undefined {
  // undefined: still loading, null: not in the catalog
  return useLiveQuery(async () => (id ? ((await db.items.get(id)) ?? null) : null), [id])
}

export function useCopiesOf(mediaItemId: string | undefined): Copy[] | undefined {
  return useLiveQuery(async () => {
    if (!mediaItemId) return []
    const copies = await db.copies.where('mediaItemId').equals(mediaItemId).toArray()
    return copies.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }, [mediaItemId])
}

/** All copies, grouped by media item (for the condition filter, FR-19). */
export function useCopiesByItem(): Map<string, Copy[]> | undefined {
  return useLiveQuery(async () => {
    const map = new Map<string, Copy[]>()
    await db.copies.each((c) => {
      const list = map.get(c.mediaItemId)
      if (list) list.push(c)
      else map.set(c.mediaItemId, [c])
    })
    return map
  }, [])
}

/** The history entries of the given copies, newest first (FR-34, FR-35). */
export function useCopyEvents(copyIds: string[]): CopyEvent[] | undefined {
  const key = copyIds.join(',')
  return useLiveQuery(async () => {
    if (copyIds.length === 0) return []
    const events = await db.copyEvents.where('copyId').anyOf(copyIds).toArray()
    return events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}
