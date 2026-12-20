import { useState } from 'react'
import {
  Badge,
  Button,
  Card,
  Group,
  PasswordInput,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { useForm } from '@mantine/form'
import { notifications } from '@mantine/notifications'
import { IconLogout } from '@tabler/icons-react'
import { useNavigate } from 'react-router'
import { useMe } from '../auth/useAuth'
import { useGuardedLogout } from '../sync/useGuardedLogout'
import { usePendingCount, useSyncEngine, useSyncStatus } from '../sync/useSync'
import { formatDateTime } from '../lib/format'
import { ErrorAlert } from '../components/ErrorAlert'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { api } from '../lib/http'
import { MIN_PASSWORD_LENGTH } from './auth/RegisterPage'
import { OnlineDetailsCard } from './settings/OnlineDetailsCard'
import { PolicyCard } from './settings/PolicyCard'
import { DevToolsCard } from './settings/DevToolsCard'
import { NotificationsCard } from './settings/NotificationsCard'
import { DevicesCard } from './settings/DevicesCard'
import { DataCard } from './settings/DataCard'
import { SelfServiceCard } from './settings/SelfServiceCard'
import { DeleteAccountButton } from './settings/DeleteAccount'

/**
 * Settings: account (FR-3, FR-72, NFR-26), notifications (FR-53, FR-54), devices (FR-82), data (UC-19), library policy (editable from step 6 on), online
 * details (NFR-20) and, while developing, the developer clock (step 7) and the checks on request (step 9).
 */
export function SettingsPage() {
  return (
    <Stack gap="lg">
      <Title order={2} visibleFrom="sm">
        Settings
      </Title>
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <Stack gap="lg">
          <AccountCard />
          <NotificationsCard />
          <SelfServiceCard />
          <ChangePasswordCard />
        </Stack>
        <Stack gap="lg">
          <SyncCard />
          <DevicesCard />
          <DataCard />
          <PolicyCard />
          <OnlineDetailsCard />
          <DevToolsCard />
        </Stack>
      </SimpleGrid>
    </Stack>
  )
}

function AccountCard() {
  const me = useMe()
  const logout = useGuardedLogout()
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  const doLogout = async () => {
    setBusy(true)
    setError(null)
    try {
      if (await logout()) navigate('/login', { replace: true })
      else setBusy(false)
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }

  return (
    <Card withBorder padding="lg">
      <Title order={4} mb="md">
        Account
      </Title>
      <Stack gap="xs">
        <Row label="Name" value={me.user.name} />
        <Row label="E-mail address" value={me.user.email} />
        <Row label="Library" value={me.library.name} />
        <Row label="This device" value={me.session.deviceName} />
      </Stack>
      <Stack gap="xs" mt="lg">
        <ErrorAlert error={error} />
        <Text size="xs" c="dimmed">
          Logging out ends the session on this device and removes the library data stored on it.
        </Text>
        <Group>
          <Button
            color="red"
            variant="light"
            leftSection={<IconLogout size={18} />}
            onClick={() => void doLogout()}
            loading={busy}
            disabled={!online}
          >
            Log out
          </Button>
          <DeleteAccountButton />
        </Group>
        {!online && (
          <Text size="xs" c="orange">
            Logging out needs an internet connection, so that the session also ends on the server.
          </Text>
        )}
      </Stack>
    </Card>
  )
}

export function ChangePasswordCard() {
  const online = useOnlineStatus()
  const [error, setError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)
  const form = useForm({
    initialValues: { current: '', password: '', confirm: '' },
    validate: {
      current: (v) => (v ? null : 'Enter your current password'),
      password: (v) => (v.length >= MIN_PASSWORD_LENGTH ? null : `Use at least ${MIN_PASSWORD_LENGTH} characters`),
      confirm: (v, values) => (v === values.password ? null : 'The passwords do not match'),
    },
  })

  const submit = form.onSubmit(async ({ current, password }) => {
    setSubmitting(true)
    setError(null)
    try {
      await api('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: current, newPassword: password },
      })
      form.reset()
      notifications.show({
        color: 'teal',
        title: 'Password changed',
        message: 'Use the new password from now on. Your other devices have been logged out.',
      })
    } catch (e) {
      setError(e)
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <Card withBorder padding="lg">
      <Title order={4} mb="md">
        Change password
      </Title>
      <form onSubmit={submit} noValidate>
        <Stack gap="sm">
          <ErrorAlert error={error} />
          <PasswordInput label="Current password" autoComplete="current-password" {...form.getInputProps('current')} />
          <PasswordInput
            label="New password"
            description={`At least ${MIN_PASSWORD_LENGTH} characters`}
            autoComplete="new-password"
            {...form.getInputProps('password')}
          />
          <PasswordInput label="Repeat new password" autoComplete="new-password" {...form.getInputProps('confirm')} />
          <Group>
            <Button type="submit" loading={submitting} disabled={!online}>
              Change password
            </Button>
          </Group>
        </Stack>
      </form>
    </Card>
  )
}

/** State of the synchronisation of this device (UC-23). */
function SyncCard() {
  const engine = useSyncEngine()
  const status = useSyncStatus()
  const pending = usePendingCount()
  return (
    <Card withBorder padding="lg" data-testid="sync-card">
      <Group justify="space-between" mb="md">
        <Title order={4}>Synchronisation</Title>
        <Badge variant="light" color={!status.online ? 'orange' : status.live ? 'teal' : 'gray'}>
          {!status.online ? 'Offline' : status.live ? 'Live' : 'Online'}
        </Badge>
      </Group>
      <Stack gap="xs">
        <Row label="Last synchronised" value={status.lastSyncedAt ? formatDateTime(status.lastSyncedAt) : 'not yet'} />
        <Row label="Changes waiting" value={String(pending)} />
        {status.lastError && <Row label="Last problem" value={status.lastError} />}
      </Stack>
      <Group mt="md">
        <Button variant="light" onClick={() => void engine.syncNow()} loading={status.syncing} disabled={!status.online}>
          Synchronise now
        </Button>
      </Group>
    </Card>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="md">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text size="sm" fw={500} ta="right" style={{ overflowWrap: 'anywhere' }}>
        {value}
      </Text>
    </Group>
  )
}
