import { useLiveQuery } from 'dexie-react-hooks'
import { localToday, todayWithOffset } from '../lib/clock'
import { db } from '../sync/db'

/**
 * Today (YYYY-MM-DD) on this device. Follows the developer clock: the screens are drawn again when the server sends
 * a new date (step 7). The offset is read from the local database itself, so that a screen opened before the
 * synchronisation has started still gets the right date.
 */
export function useToday(): string {
  return useLiveQuery(
    async () => todayWithOffset((await db.getMeta<number>('clockOffset')) ?? 0),
    [],
    localToday(),
  )
}
