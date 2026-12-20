import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/useAuth'
import { setClockOffset } from '../lib/clock'
import { db } from './db'
import { SyncEngine } from './engine'
import { SyncContext } from './useSync'

/** Runs the synchronisation while a user is logged in on this device (UC-23). */
export function SyncProvider({ children, engine: given }: { children: ReactNode; engine?: SyncEngine }) {
  const { state } = useAuth()
  const [engine] = useState(() => given ?? new SyncEngine(db))
  const userId = state.status === 'authenticated' && state.me.role !== 'PATRON' ? state.me.user.id : null

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void (async () => {
      // The local copy belongs to one account; another account must never see it.
      const owner = await db.getMeta<string>('userId')
      if (owner && owner !== userId) await db.wipe()
      await db.setMeta('userId', userId)
      // the developer clock of the library (step 7), as last received from the server
      setClockOffset((await db.getMeta<number>('clockOffset')) ?? 0)
      if (!cancelled) engine.start()
      // NFR-6: ask the browser not to clear the local copy (and the unsent changes) when space runs low
      void navigator.storage?.persist?.().catch(() => false)
    })()
    return () => {
      cancelled = true
      engine.stop()
    }
  }, [engine, userId])

  // a notification of the device arrived (public/push-handler.js): fetch it at once (FR-53)
  useEffect(() => {
    if (!userId || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === 'plms-push') void engine.syncNow()
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [engine, userId])

  return <SyncContext.Provider value={engine}>{children}</SyncContext.Provider>
}
