import { useEffect, useState } from 'react'
import { Badge, Button, Card, Group, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconClockPlay, IconRefreshAlert } from '@tabler/icons-react'
import { notifications } from '@mantine/notifications'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { useToday } from '../../hooks/useToday'
import { setClockOffset } from '../../lib/clock'
import { api } from '../../lib/http'
import { showDate } from '../../loans/loanRules'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

/** Answer of /api/dev/clock (server: DevClockControl.ClockState). */
interface ClockState {
  enabled: boolean
  offsetSeconds: number
  offsetDays: number
  today: string
  now: string
}

/**
 * Developer tools (step 7): the developer clock moves the date of the library, so that due dates, overdue loans and
 * renewals (later also fines and reminders) can be tried without waiting. Shown only when the server runs with the
 * developer tools turned on (pnpm dev). The date applies to all devices of the library.
 */
export function DevToolsCard() {
  const online = useOnlineStatus()
  const engine = useSyncEngine()
  const today = useToday()
  const [state, setState] = useState<ClockState | null>(null)
  const [date, setDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!online) return
    let cancelled = false
    api<ClockState>('/api/dev/clock')
      .then((s) => !cancelled && setState(s))
      .catch(() => !cancelled && setState(null))
    return () => {
      cancelled = true
    }
  }, [online])

  if (!state?.enabled) return null

  const change = async (body: { days?: number; date?: string; reset?: boolean }) => {
    setBusy(true)
    setError(null)
    try {
      const next = await api<ClockState>('/api/dev/clock', { method: 'POST', body })
      setState(next)
      // at once on this device; the other devices get it with the synchronisation
      await db.setMeta('clockOffset', next.offsetSeconds)
      setClockOffset(next.offsetSeconds)
      void engine.syncNow()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  // UC-16 at once: the hourly check of due dates, overdue loans, holds and low stock
  /** NFR-7 without waiting a day (step 14) */
  const autoBackup = async () => {
    setBusy(true)
    setError(null)
    try {
      await api('/api/dev/auto-backup', { method: 'POST', body: {} })
      window.dispatchEvent(new Event('plms:auto-backups'))
      notifications.show({ color: 'teal', title: 'Backup made', message: 'See “Automatic backups” under Data.' })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const runChecks = async () => {
    setBusy(true)
    setError(null)
    try {
      const { issued } = await api<{ issued: number }>('/api/notifications/check', { method: 'POST', body: {} })
      void engine.syncNow()
      notifications.show({
        color: issued ? 'teal' : 'gray',
        title: 'Checks done',
        message: issued ? `${issued} new notification${issued === 1 ? '' : 's'}.` : 'Nothing new to notify.',
      })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const days = state.offsetDays
  return (
    <Card withBorder padding="lg" data-testid="dev-tools-card">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Developer tools</Title>
        <Badge variant="light" color="grape">
          for testing
        </Badge>
      </Group>
      <Text size="sm" c="dimmed" mb="md">
        The developer clock moves the date of your library on all your devices, so that due dates, overdue loans, holds
        and reminders can be tried without waiting. Moving it runs the hourly checks at once. Logins are not affected.
      </Text>
      <Stack gap="sm">
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            Date in the app
          </Text>
          <Text size="sm" fw={600} data-testid="dev-clock-date">
            {showDate(today)}
            {days !== 0 && ` (${days > 0 ? '+' : ''}${days} day${Math.abs(days) === 1 ? '' : 's'})`}
          </Text>
        </Group>
        <ErrorAlert error={error} />
        <Group gap="xs">
          <Button size="xs" variant="light" leftSection={<IconClockPlay size={14} />} onClick={() => void change({ days: 1 })} loading={busy}>
            +1 day
          </Button>
          <Button size="xs" variant="light" onClick={() => void change({ days: 7 })} disabled={busy}>
            +7 days
          </Button>
          <Button size="xs" variant="subtle" onClick={() => void change({ reset: true })} disabled={busy || days === 0}>
            Back to today
          </Button>
        </Group>
        <Group gap="xs" align="flex-end">
          <TextInput
            type="date"
            label="Go to date"
            value={date}
            onChange={(e) => setDate(e.currentTarget.value)}
            style={{ flex: 1 }}
          />
          <Button variant="default" onClick={() => void change({ date })} disabled={busy || !date}>
            Set date
          </Button>
        </Group>
        <Group gap="xs">
          <Button size="xs" variant="light" color="grape" leftSection={<IconRefreshAlert size={14} />} onClick={() => void runChecks()} disabled={busy}>
            Run checks now
          </Button>
          <Button size="xs" variant="light" color="grape" onClick={() => void autoBackup()} disabled={busy}>
            Make the daily backup now
          </Button>
        </Group>
      </Stack>
    </Card>
  )
}
