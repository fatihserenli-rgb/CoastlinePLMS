import { useLiveQuery } from 'dexie-react-hooks'
import type { MediaItem } from '../catalog/types'
import { db } from '../sync/db'
import type { Progress } from './types'

/** The progress of a media item (undefined while loading, null if none yet). */
export function useProgress(mediaItemId: string | undefined): Progress | null | undefined {
  return useLiveQuery(async () => (mediaItemId ? ((await db.progress.get(mediaItemId)) ?? null) : null), [mediaItemId])
}

/** The progress of all items, by media item (the catalog shows it on the item cards, FR-61). */
export function useAllProgress(): Map<string, Progress> | undefined {
  return useLiveQuery(async () => new Map((await db.progress.toArray()).map((p) => [p.id, p])), [])
}

/** Dashboard (Figure 3.16 "Current progress"): the items in progress, the most recently read first. */
export function useInProgress(): { item: MediaItem; progress: Progress }[] | undefined {
  return useLiveQuery(async () => {
    const rows = await db.progress.where('status').equals('IN_PROGRESS').toArray()
    const items = await db.items.bulkGet(rows.map((p) => p.id))
    return rows
      .map((progress, i) => ({ item: items[i], progress }))
      .filter((r): r is { item: MediaItem; progress: Progress } => !!r.item)
      .sort(
        (a, b) =>
          (b.progress.lastSessionOn ?? '').localeCompare(a.progress.lastSessionOn ?? '') ||
          a.item.title.localeCompare(b.item.title),
      )
  }, [])
}

/**
 * The milestones this device has just shown itself (FR-75, scenario logReadingOnTheTrain: also offline). When the
 * server's notification for the same milestone arrives, it is not shown a second time (it stays in the list).
 */
const announced = new Set<string>()

export function markAnnounced(mediaItemId: string) {
  announced.add(mediaItemId)
}

/** Whether the milestone notification of the item was shown already; the mark is used up. */
export function takeAnnounced(mediaItemId: string | null): boolean {
  if (!mediaItemId || !announced.has(mediaItemId)) return false
  announced.delete(mediaItemId)
  return true
}
