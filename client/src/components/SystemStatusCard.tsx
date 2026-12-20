import { useCallback, useEffect, useState } from 'react'
import { Button, Card, Group, Loader, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconAlertTriangle, IconCircleCheck, IconPlugConnectedX } from '@tabler/icons-react'
import { fetchSystemStatus, type SystemStatus } from '../lib/api'
import { formatDateTime } from '../lib/format'

const REFRESH_MS = 15000

/** Shows whether the server and the cloud database are reachable (step 1 health check). */
export function SystemStatusCard() {
  const [status, setStatus] = useState<SystemStatus | null>(null)
  const [checking, setChecking] = useState(false)

  const load = useCallback(() => fetchSystemStatus().then(setStatus), [])

  // Check on mount and then regularly, so that a stopped server is noticed.
  useEffect(() => {
    void load()
    const id = setInterval(() => void load(), REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  const check = async () => {
    setChecking(true)
    await load()
    setChecking(false)
  }

  return (
    <Card withBorder padding="lg" data-testid="system-status">
      <Group justify="space-between" mb="sm">
        <Title order={4}>System status</Title>
        <Button size="xs" variant="light" onClick={() => void check()} loading={checking}>
          Check again
        </Button>
      </Group>
      {status === null ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text c="dimmed">Contacting the server…</Text>
        </Group>
      ) : status.kind === 'unreachable' ? (
        <StatusLine
          color="red"
          icon={<IconPlugConnectedX size={18} />}
          title="Server unreachable"
          detail={`${status.reason}. Start the server with "pnpm dev" and try again.`}
        />
      ) : (
        <Stack gap="xs">
          <StatusLine color="teal" icon={<IconCircleCheck size={18} />} title="Server running" detail={`PLMS ${status.health.version}`} />
          {status.kind === 'up' ? (
            <StatusLine
              color="teal"
              icon={<IconCircleCheck size={18} />}
              title="Database connected"
              detail={`PostgreSQL ${status.health.database.version} · schema version ${status.health.database.schemaVersion}`}
            />
          ) : (
            <StatusLine
              color="orange"
              icon={<IconAlertTriangle size={18} />}
              title="Database unreachable"
              detail='The server cannot reach PostgreSQL. Check that Docker is running ("docker compose ps").'
            />
          )}
          <Text size="xs" c="dimmed">
            Server time: {formatDateTime(status.health.serverTime)}
          </Text>
        </Stack>
      )}
    </Card>
  )
}

function StatusLine(props: { color: string; icon: React.ReactNode; title: string; detail: string }) {
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      <ThemeIcon color={props.color} variant="light" radius="xl">
        {props.icon}
      </ThemeIcon>
      <div>
        <Text fw={600}>{props.title}</Text>
        <Text size="sm" c="dimmed">
          {props.detail}
        </Text>
      </div>
    </Group>
  )
}
