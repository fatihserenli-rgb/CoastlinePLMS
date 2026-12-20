import { useCallback, useEffect, useState } from 'react'
import { Alert, Badge, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import { IconDeviceDesktop, IconDeviceMobile, IconLogout } from '@tabler/icons-react'
import { useNavigate } from 'react-router'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { formatDateTime } from '../../lib/format'
import { api } from '../../lib/http'
import { useGuardedLogout } from '../../sync/useGuardedLogout'

/** One device as the server lists it (server: DeviceControl.DeviceView). */
export interface DeviceView {
  id: string
  name: string
  platform: string
  signedInAt: string
  lastSeenAt: string
  lastSyncedAt: string | null
  current: boolean
}

const PHONE = /android|ios|iphone|ipad|mobile/i

/**
 * UC-24 Manage Devices (FR-82): every device on which the account is logged in, with its platform and the time of its
 * last synchronisation; "Sign out" ends the session of a device, which then removes its local data when it is online
 * again. This device is logged out as usual (UC-24 3a).
 */
export function DevicesCard() {
  const online = useOnlineStatus()
  const logout = useGuardedLogout()
  const navigate = useNavigate()
  const [devices, setDevices] = useState<DeviceView[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [persistent, setPersistent] = useState<boolean | null>(null)

  const load = useCallback(async () => {
    try {
      setDevices(await api<DeviceView[]>('/api/devices'))
      setError(null)
    } catch (e) {
      setError(e)
    }
  }, [])

  useEffect(() => {
    if (!online) return
    let cancelled = false
    api<DeviceView[]>('/api/devices')
      .then((d) => !cancelled && setDevices(d))
      .catch((e: unknown) => !cancelled && setError(e))
    return () => {
      cancelled = true
    }
  }, [online])

  useEffect(() => {
    void navigator.storage
      ?.persisted?.()
      .then(setPersistent)
      .catch(() => setPersistent(null))
  }, [])

  const signOut = (d: DeviceView) => {
    if (d.current) {
      void logout().then((done) => done && navigate('/login', { replace: true }))
      return
    }
    modals.openConfirmModal({
      title: `Sign out “${d.name}”?`,
      children: (
        <Text size="sm">
          The device is logged out. When it connects again it removes the library data stored on it. Changes made on it
          that have not been synchronised yet are lost.
        </Text>
      ),
      labels: { confirm: 'Sign out', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await api(`/api/devices/${d.id}`, { method: 'DELETE' })
          notifications.show({ color: 'teal', title: 'Device signed out', message: `${d.name} is no longer signed in.` })
        } catch (e) {
          setError(e)
        }
        await load()
      },
    })
  }

  return (
    <Card withBorder padding="lg" data-testid="devices-card">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Devices</Title>
        {devices && (
          <Text size="sm" c="dimmed">
            {devices.length} signed in
          </Text>
        )}
      </Group>
      <Text size="sm" c="dimmed" mb="md">
        The computers, tablets and phones on which you are logged in. Sign out a device you no longer use or have lost.
      </Text>
      <Stack gap="sm">
        <ErrorAlert error={error} />
        {!online && (
          <Alert color="gray" variant="light">
            The device list needs an internet connection.
          </Alert>
        )}
        {online && !devices && !error && <Loader size="sm" />}
        {devices?.map((d) => (
          <Group key={d.id} justify="space-between" wrap="nowrap" gap="sm" data-testid="device">
            <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
              {PHONE.test(`${d.name} ${d.platform}`) ? <IconDeviceMobile size={22} /> : <IconDeviceDesktop size={22} />}
              <div style={{ minWidth: 0 }}>
                <Group gap={6}>
                  <Text size="sm" fw={600} truncate>
                    {d.name}
                  </Text>
                  {d.current && (
                    <Badge size="xs" variant="light" color="teal">
                      This device
                    </Badge>
                  )}
                </Group>
                <Text size="xs" c="dimmed">
                  {d.platform} · {d.lastSyncedAt ? `last synchronised ${formatDateTime(d.lastSyncedAt)}` : 'not synchronised yet'}
                </Text>
                <Text size="xs" c="dimmed">
                  Signed in {formatDateTime(d.signedInAt)}
                </Text>
              </div>
            </Group>
            <Button
              size="xs"
              variant="subtle"
              color={d.current ? 'gray' : 'red'}
              leftSection={<IconLogout size={14} />}
              style={{ flexShrink: 0 }}
              onClick={() => signOut(d)}
              aria-label={d.current ? 'Sign out this device' : `Sign out ${d.name}`}
            >
              Sign out
            </Button>
          </Group>
        ))}
        {persistent !== null && (
          <Text size="xs" c="dimmed" data-testid="storage-note">
            {persistent
              ? 'This device keeps the library data permanently; the browser does not clear it to free space.'
              : 'The browser may clear the data of PLMS on this device when space runs low; synchronise before going offline for long.'}
          </Text>
        )}
      </Stack>
    </Card>
  )
}
