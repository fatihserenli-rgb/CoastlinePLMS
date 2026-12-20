import { useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, Group, Stack, Switch, Text, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconBell, IconBellOff, IconSend } from '@tabler/icons-react'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { api } from '../../lib/http'
import { pushState, turnPushOff, turnPushOn, type PushState } from '../../notifications/push'

/** Answer of /api/notifications/settings (server: NotificationControl.Settings). */
interface Settings {
  emailReminders: boolean
  readingReminders: boolean
  pushPublicKey: string
  pushOnThisDevice: boolean
}

const STATE_TEXT: Record<PushState, { label: string; color: string }> = {
  unsupported: { label: 'not supported', color: 'gray' },
  denied: { label: 'blocked', color: 'red' },
  off: { label: 'off', color: 'gray' },
  on: { label: 'on', color: 'teal' },
}

/**
 * Notification settings (FR-53, FR-54, FR-74): notifications of this device (Web Push, also when the app is closed), a
 * test notification, reminder e-mails to the patrons and reading reminders.
 */
export function NotificationsCard() {
  const online = useOnlineStatus()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    let cancelled = false
    void pushState()
      .then((s) => !cancelled && setState(s))
      .catch(() => !cancelled && setState('unsupported'))
    if (online)
      api<Settings>('/api/notifications/settings')
        .then((s) => !cancelled && setSettings(s))
        .catch((e) => !cancelled && setError(e))
    return () => {
      cancelled = true
    }
  }, [online])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const on = () =>
    run(async () => {
      const next = await turnPushOn(settings!.pushPublicKey)
      setState(next)
      if (next === 'on') notifications.show({ color: 'teal', title: 'Notifications on', message: 'This device now shows the notifications of your library.' })
    })
  const off = () => run(async () => setState(await turnPushOff()))
  const test = () =>
    run(async () => {
      await api('/api/notifications/push-test', { method: 'POST', body: {} })
      notifications.show({ color: 'teal', title: 'Test sent', message: 'The notification should appear on this device in a few seconds.' })
    })
  const change = (body: Partial<Pick<Settings, 'emailReminders' | 'readingReminders'>>) =>
    run(async () => setSettings(await api<Settings>('/api/notifications/settings', { method: 'PUT', body })))

  const s = state ? STATE_TEXT[state] : null
  return (
    <Card withBorder padding="lg" data-testid="notifications-card">
      <Title order={4} mb="xs">
        Notifications
      </Title>
      <Text size="sm" c="dimmed" mb="md">
        PLMS checks every hour for loans due soon or overdue, reservations ready or expired, items low in stock and
        books or DVDs you have not continued. Milestones of your reading are notified as well. The notifications appear
        under the bell.
      </Text>
      <Stack gap="md">
        <ErrorAlert error={error} />
        <div>
          <Group justify="space-between" mb={4}>
            <Text size="sm" fw={600}>
              On this device
            </Text>
            {s && (
              <Badge variant="light" color={s.color} data-testid="push-state">
                {s.label}
              </Badge>
            )}
          </Group>
          <Text size="xs" c="dimmed" mb="xs">
            Also shown as a notification of the device when PLMS is closed.
          </Text>
          {state === 'unsupported' && (
            <Alert color="gray" variant="light">
              This browser cannot show notifications. On an iPhone, add PLMS to the home screen first and open it from
              there.
            </Alert>
          )}
          {state === 'denied' && (
            <Alert color="orange" variant="light">
              Notifications are blocked for this site. Allow them in the site settings of the browser (the lock or
              settings icon next to the address), then reload the page.
            </Alert>
          )}
          <Group gap="xs">
            {state === 'off' && (
              <Button size="xs" leftSection={<IconBell size={16} />} onClick={() => void on()} loading={busy} disabled={!online || !settings}>
                Turn on
              </Button>
            )}
            {state === 'on' && (
              <>
                <Button size="xs" variant="light" leftSection={<IconSend size={16} />} onClick={() => void test()} loading={busy} disabled={!online}>
                  Send a test notification
                </Button>
                <Button size="xs" variant="subtle" color="gray" leftSection={<IconBellOff size={16} />} onClick={() => void off()} disabled={busy || !online}>
                  Turn off
                </Button>
              </>
            )}
          </Group>
        </div>
        <Switch
          label="E-mail reminders to patrons"
          description="Patrons with an e-mail address get a reminder before the due date, when a loan is overdue (once a day) and when a reservation is ready."
          checked={settings?.emailReminders ?? false}
          onChange={(e) => void change({ emailReminders: e.currentTarget.checked })}
          disabled={!settings || busy || !online}
          data-testid="email-reminders"
        />
        <Switch
          label="Reading reminders"
          description="A reminder when no session has been logged for a book or DVD in progress during the reading reminder interval of the policy."
          checked={settings?.readingReminders ?? false}
          onChange={(e) => void change({ readingReminders: e.currentTarget.checked })}
          disabled={!settings || busy || !online}
          data-testid="reading-reminders"
        />
      </Stack>
    </Card>
  )
}
