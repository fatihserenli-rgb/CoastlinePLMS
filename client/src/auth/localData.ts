import { db } from '../sync/db'
import type { Me } from './types'

/**
 * Data of the logged-in user kept on this device, so that the app can open while offline.
 * The local copy of the library itself is in IndexedDB (sync/db.ts).
 */
const SESSION_KEY = 'plms.session'

export function readCachedSession(): Me | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Me) : null
  } catch {
    return null
  }
}

export function cacheSession(me: Me) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(me))
  } catch {
    // storage not available (private mode): the app still works online
  }
}

/** Forgets the login on this device but keeps the local data (NFR-6: unsent changes). */
export function forgetSession() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    // ignore
  }
}

/** Removes everything this device keeps about the library (FR-72). */
export async function clearLocalData() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    // ignore
  }
  await db.wipe()
}
