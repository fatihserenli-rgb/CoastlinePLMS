import { createContext, useContext, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { SyncEngine, SyncStatus } from './engine'

export const SyncContext = createContext<SyncEngine | null>(null)

export function useSyncEngine(): SyncEngine {
  const engine = useContext(SyncContext)
  if (!engine) throw new Error('useSyncEngine must be used inside <SyncProvider>')
  return engine
}

export function useSyncStatus(): SyncStatus {
  const engine = useSyncEngine()
  return useSyncExternalStore(engine.subscribe, engine.getStatus)
}

/** Number of changes made on this device that have not reached the server yet. */
export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.where('state').equals('pending').count(), [], 0)
}

/** Ids of rows with changes that have not reached the server yet (shown as "not synchronised"). */
export function usePendingIds(): Set<string> {
  return useLiveQuery(
    async () => {
      const ids = new Set<string>()
      for (const e of await db.outbox.where('state').equals('pending').toArray()) {
        const p = e.payload as {
          id?: string
          mediaItemId?: string
          copyId?: string
          patronId?: string
          firstCopy?: { id: string }
        }
        for (const id of [p.id, p.mediaItemId, p.copyId, p.patronId, p.firstCopy?.id]) if (id) ids.add(id)
      }
      return ids
    },
    [],
    new Set<string>(),
  )
}
