import { useState } from 'react'
import { Alert, Anchor, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  IconAlertTriangle,
  IconArrowsDiff,
  IconClockHour4,
  IconCloudDownload,
  IconCloudUpload,
  IconWifiOff,
} from '@tabler/icons-react'
import { Link } from 'react-router'
import { todayWithOffset } from '../lib/clock'
import { formatDateTime } from '../lib/format'
import { showDate } from '../loans/loanRules'
import { ConflictDialog } from './ConflictDialog'
import { db } from './db'
import { usePendingCount, useSyncStatus } from './useSync'

/**
 * Offline banner with the number of waiting changes (FR-79, Figure 3.19a), conflicts with other devices (FR-81),
 * refused changes, and a note while the developer clock has moved the date of the library (step 7).
 */
export function SyncStatusBar() {
  const status = useSyncStatus()
  const pending = usePendingCount()
  const rejected = useLiveQuery(() => db.rejected.orderBy('seq').toArray(), [], [])
  const clockOffset = useLiveQuery(() => db.getMeta<number>('clockOffset'), [], 0) ?? 0
  const conflicts = useLiveQuery(() => db.conflicts.orderBy('seq').toArray(), [], [])
  const [showRejected, setShowRejected] = useState(false)
  const [showConflicts, setShowConflicts] = useState(false)
  const changes = (n: number) => `${n} change${n === 1 ? '' : 's'}`
  const quiet =
    status.online &&
    pending === 0 &&
    rejected.length === 0 &&
    conflicts.length === 0 &&
    !status.downloading &&
    clockOffset === 0

  return (
    <Stack gap="xs" mb={quiet ? 0 : 'md'}>
      {clockOffset !== 0 && (
        <Alert color="grape" variant="light" icon={<IconClockHour4 size={18} />} data-testid="dev-clock-banner">
          <Text size="sm">
            Developer clock: the app works with the date <b>{showDate(todayWithOffset(clockOffset))}</b>.{' '}
            <Anchor component={Link} to="/settings" size="sm">
              Change
            </Anchor>
          </Text>
        </Alert>
      )}
      {!status.online && (
        <Alert color="orange" variant="light" icon={<IconWifiOff size={18} />} data-testid="offline-banner">
          {pending > 0
            ? `Offline – ${changes(pending)} will be synchronised when the connection is back.`
            : 'Offline – you can keep working; your changes are saved on this device and synchronised later.'}
        </Alert>
      )}
      {status.online && status.downloading && (
        <Alert color="blue" variant="light" icon={<IconCloudDownload size={18} />} data-testid="download-banner">
          Downloading your library to this device…
        </Alert>
      )}
      {status.online && pending > 0 && (
        <Alert color="blue" variant="light" icon={<IconCloudUpload size={18} />} data-testid="pending-banner">
          Synchronising {changes(pending)}…
        </Alert>
      )}
      {conflicts.length > 0 && (
        <Alert color="orange" variant="light" icon={<IconArrowsDiff size={18} />} data-testid="conflict-banner">
          <Group justify="space-between" gap="xs">
            <Text size="sm">
              {changes(conflicts.length)} of this device {conflicts.length === 1 ? 'conflicts' : 'conflict'} with
              changes made on another device. Choose the version to keep.
            </Text>
            <Button size="xs" variant="white" color="orange" onClick={() => setShowConflicts(true)}>
              Resolve
            </Button>
          </Group>
        </Alert>
      )}
      <ConflictDialog conflicts={conflicts} opened={showConflicts} onClose={() => setShowConflicts(false)} />
      {rejected.length > 0 && (
        <Alert color="red" variant="light" icon={<IconAlertTriangle size={18} />} data-testid="rejected-banner">
          <Group justify="space-between" gap="xs">
            <Text size="sm">
              {changes(rejected.length)} could not be saved on the server and {rejected.length === 1 ? 'was' : 'were'}{' '}
              undone on this device.
            </Text>
            <Button size="xs" variant="white" color="red" onClick={() => setShowRejected(true)}>
              Show details
            </Button>
          </Group>
        </Alert>
      )}
      <Modal opened={showRejected} onClose={() => setShowRejected(false)} title="Changes not saved" size="lg">
        <Stack gap="sm">
          {rejected.map((r) => (
            <Alert key={r.seq} color="red" variant="light" title={r.summary}>
              <Text size="sm">{r.message}</Text>
              {r.hint && (
                <Text size="sm" c="dimmed">
                  {r.hint}
                </Text>
              )}
              <Text size="xs" c="dimmed" mt={4}>
                {formatDateTime(r.at)}
              </Text>
            </Alert>
          ))}
          <Group justify="flex-end">
            <Button
              variant="light"
              onClick={() => {
                void db.rejected.clear()
                setShowRejected(false)
              }}
            >
              Dismiss all
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  )
}
