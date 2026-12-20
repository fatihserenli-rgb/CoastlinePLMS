import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../sync/db'
import type { AppNotification } from './types'

/** FR-53: the notification list, newest first. */
export function useNotifications(): AppNotification[] | undefined {
  return useLiveQuery(async () => (await db.notifications.orderBy('createdOn').reverse().toArray()).slice(0, 200), [])
}

export function useUnreadCount(): number {
  return useLiveQuery(async () => db.notifications.filter((n) => !n.read).count(), [], 0)
}

/** What happened to the reminder e-mail to the patron (FR-54, UC-16 5a). */
export function emailNote(n: Pick<AppNotification, 'emailStatus' | 'emailTo' | 'emailError'>): string | null {
  switch (n.emailStatus) {
    case 'SENT':
      return `Reminder e-mailed to ${n.emailTo}`
    case 'FAILED':
      return `The reminder e-mail to ${n.emailTo} could not be sent${n.emailError ? ` (${n.emailError})` : ''}`
    case 'NO_ADDRESS':
      return 'No reminder e-mail: the patron has no e-mail address'
    default:
      return null
  }
}
