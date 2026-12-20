import { useEffect, useState } from 'react'
import { Badge, Button, Card, Group, Text, Title } from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import { IconMailForward, IconUserX } from '@tabler/icons-react'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { formatDateTime } from '../../lib/format'
import { api } from '../../lib/http'
import type { Patron } from '../../patrons/types'

/** Answer of /api/self-service/patrons/{id} (server: SelfServiceControl.AccountState). */
interface LoginState {
  state: 'NONE' | 'INVITED' | 'ACTIVE'
  email: string | null
  invitedAt: string | null
  lastLoginAt: string | null
}

/** FR-8: the login of the patron for self-service – invite, send again, remove. */
export function PatronLoginCard({ patron }: { patron: Patron }) {
  const online = useOnlineStatus()
  const [login, setLogin] = useState<LoginState | null>(null)
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!online) return
    let cancelled = false
    Promise.all([
      api<LoginState>(`/api/self-service/patrons/${patron.id}`),
      api<{ enabled: boolean }>('/api/self-service'),
    ])
      .then(([l, s]) => {
        if (cancelled) return
        setLogin(l)
        setEnabled(s.enabled)
      })
      .catch((e: unknown) => !cancelled && setError(e))
    return () => {
      cancelled = true
    }
  }, [online, patron.id])

  const run = async (action: () => Promise<LoginState>, done: string) => {
    setBusy(true)
    setError(null)
    try {
      setLogin(await action())
      notifications.show({ color: 'teal', title: done, message: patron.name })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const invite = () =>
    run(() => api<LoginState>(`/api/self-service/patrons/${patron.id}/invite`, { method: 'POST', body: {} }), 'Invitation sent')
  const remove = () =>
    modals.openConfirmModal({
      title: `Remove the login of ${patron.name}?`,
      children: (
        <Text size="sm">
          {patron.name} can no longer log in and is logged out on all devices. The patron, the loans and the fines stay.
        </Text>
      ),
      labels: { confirm: 'Remove login', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () =>
        void run(() => api<LoginState>(`/api/self-service/patrons/${patron.id}`, { method: 'DELETE' }), 'Login removed'),
    })

  const badge =
    login?.state === 'ACTIVE' ? (
      <Badge color="teal" variant="light">
        can log in
      </Badge>
    ) : login?.state === 'INVITED' ? (
      <Badge color="orange" variant="light">
        invited
      </Badge>
    ) : (
      <Badge color="gray" variant="light">
        no login
      </Badge>
    )

  return (
    <Card withBorder padding="lg" data-testid="patron-login">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Self-service login</Title>
        {login && badge}
      </Group>
      <ErrorAlert error={error} />
      {!online ? (
        <Text size="sm" c="dimmed">
          Needs an internet connection.
        </Text>
      ) : !login ? null : login.state === 'NONE' ? (
        <>
          <Text size="sm" c="dimmed" mb="sm">
            {enabled === false
              ? 'Patron self-service is turned off (Settings → Patron self-service).'
              : !patron.email
                ? 'Enter an e-mail address for the patron to send an invitation.'
                : `An invitation e-mail is sent to ${patron.email}; with it the patron chooses a password and can see the own loans, reservations and fines.`}
          </Text>
          <Button size="xs" leftSection={<IconMailForward size={16} />} onClick={() => void invite()} loading={busy} disabled={!enabled || !patron.email}>
            Invite
          </Button>
        </>
      ) : (
        <>
          <Text size="sm" mb="sm" data-testid="patron-login-state">
            {login.state === 'ACTIVE'
              ? `Logs in with ${login.email}${login.lastLoginAt ? ` · last seen ${formatDateTime(login.lastLoginAt)}` : ''}.`
              : `Invitation sent to ${login.email}${login.invitedAt ? ` on ${formatDateTime(login.invitedAt)}` : ''}; the patron has not chosen a password yet.`}
          </Text>
          <Group gap="xs">
            {login.state === 'INVITED' && (
              <Button size="xs" variant="light" leftSection={<IconMailForward size={16} />} onClick={() => void invite()} loading={busy} disabled={!enabled}>
                Send again
              </Button>
            )}
            <Button size="xs" variant="subtle" color="red" leftSection={<IconUserX size={16} />} onClick={remove} disabled={busy}>
              Remove login
            </Button>
          </Group>
        </>
      )}
    </Card>
  )
}
