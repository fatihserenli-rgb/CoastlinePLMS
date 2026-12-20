import { useEffect, useState } from 'react'
import { Card, Switch, Text, Title } from '@mantine/core'
import { ErrorAlert } from '../../components/ErrorAlert'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { api } from '../../lib/http'

/**
 * FR-8 "where patron self-service is enabled": the librarian lets patrons log in with their own login, see their
 * loans, reservations and fines, renew and reserve. Patrons are invited on their page.
 */
export function SelfServiceCard() {
  const online = useOnlineStatus()
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!online) return
    let cancelled = false
    api<{ enabled: boolean }>('/api/self-service')
      .then((s) => !cancelled && setEnabled(s.enabled))
      .catch((e: unknown) => !cancelled && setError(e))
    return () => {
      cancelled = true
    }
  }, [online])

  const change = async (on: boolean) => {
    setBusy(true)
    setError(null)
    try {
      setEnabled((await api<{ enabled: boolean }>('/api/self-service', { method: 'PUT', body: { enabled: on } })).enabled)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card withBorder padding="lg" data-testid="self-service-card">
      <Title order={4} mb="xs">
        Patron self-service
      </Title>
      <ErrorAlert error={error} />
      <Switch
        label="Patrons can log in"
        description="Invited patrons see their loans, reservations and fines, renew loans and reserve items from their own devices. Invite a patron on the page of the patron. Turning it off logs all patrons out."
        checked={enabled ?? false}
        onChange={(e) => void change(e.currentTarget.checked)}
        disabled={enabled === null || busy || !online}
        data-testid="self-service-switch"
      />
      {!online && (
        <Text size="xs" c="dimmed" mt="xs">
          Needs an internet connection.
        </Text>
      )}
    </Card>
  )
}
