import { Text } from '@mantine/core'
import { openConfirmModal } from '@mantine/modals'
import { useAuth } from '../auth/useAuth'
import { db } from './db'
import { useSyncEngine } from './useSync'

function confirm(pending: number): Promise<boolean> {
  return new Promise((resolve) =>
    openConfirmModal({
      title: 'Changes not synchronised',
      children: (
        <Text size="sm">
          {pending} change{pending === 1 ? ' has' : 's have'} not reached the server yet. Logging out removes the
          library data from this device, so these changes would be lost.
        </Text>
      ),
      labels: { confirm: 'Log out and lose the changes', cancel: 'Stay logged in' },
      confirmProps: { color: 'red' },
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
      onClose: () => resolve(false),
    }),
  )
}

/**
 * Logout (FR-72) that protects unsynchronised changes: it first tries to send them, and asks before logging
 * out if some could not be sent. Returns false if the user decided to stay logged in.
 */
export function useGuardedLogout() {
  const engine = useSyncEngine()
  const { logout } = useAuth()
  return async (): Promise<boolean> => {
    await engine.syncNow()
    const pending = await db.outbox.where('state').equals('pending').count()
    if (pending > 0 && !(await confirm(pending))) return false
    await logout()
    return true
  }
}
