import { useState } from 'react'
import { Alert, Anchor, Badge, Button, Card, Center, Group, Image, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconClockHour4 } from '@tabler/icons-react'
import { Link, useParams } from 'react-router'
import { KIND_LABEL, SOURCE_LABEL } from '../../catalog/types'
import { ErrorAlert } from '../../components/ErrorAlert'
import { api } from '../../lib/http'
import { showDate } from '../../loans/loanRules'
import { usePatronApi, type MyReservation, type PatronItem } from './patronApi'

/**
 * A media item for a patron (UC-6 step 4: no data of other patrons) and UC-11 Reserve Media Item by the patron.
 */
export function PatronItemPage() {
  const { id } = useParams()
  const { data: item, error, reload } = usePatronApi<PatronItem>(`/api/patron/catalog/${id}`)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<unknown>(null)

  if (!item) {
    return error ? (
      <Stack>
        <ErrorAlert error={error} />
        <Anchor component={Link} to="/my/catalog">
          Back to the catalog
        </Anchor>
      </Stack>
    ) : (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }

  const reserve = async () => {
    setBusy(true)
    setActionError(null)
    try {
      const r = await api<MyReservation>('/api/patron/reservations', { method: 'POST', body: { mediaItemId: item.id } })
      notifications.show({
        color: 'teal',
        title: 'Reserved',
        message: `You are number ${r.position} in the queue for “${item.title}”. “My account” shows when a copy is held for you.`,
      })
      reload()
    } catch (e) {
      setActionError(e)
    } finally {
      setBusy(false)
    }
  }

  const details: [string, string | number | null][] = [
    ['Year', item.year],
    ['Genre', item.genre],
    [item.kind === 'BOOK' ? 'Publisher' : 'Studio', item.publisher],
    [item.kind === 'BOOK' ? 'Pages' : 'Runtime', item.kind === 'BOOK' ? item.pages : item.runtimeMinutes ? `${item.runtimeMinutes} min` : null],
    ['Language', item.language],
    ['ISBN', item.isbn],
  ]
  const mine = item.myReservation
  return (
    <Stack gap="lg">
      <Anchor component={Link} to="/my/catalog" size="sm">
        ← Catalog
      </Anchor>
      <Group align="flex-start" wrap="nowrap" gap="lg">
        {item.coverImage && <Image src={item.coverImage} w={96} radius="sm" alt="" visibleFrom="xs" />}
        <div style={{ minWidth: 0 }}>
          <Badge variant="light" color="gray">
            {KIND_LABEL[item.kind]}
          </Badge>
          <Title order={2} mt={4}>
            {item.title}
          </Title>
          {item.creator && <Text c="dimmed">{item.creator}</Text>}
        </div>
      </Group>

      <Card withBorder padding="lg" data-testid="patron-availability">
        <Group justify="space-between" mb="xs">
          <Title order={4}>Availability</Title>
          <Badge variant="light" color={item.available > 0 ? 'teal' : 'red'}>
            {item.available > 0 ? `${item.available} available` : 'None available'}
          </Badge>
        </Group>
        <Stack gap={4} mb="sm">
          {item.copies.map((c) => (
            <Text key={c.number} size="sm" data-testid="patron-copy">
              Copy {c.number}: {c.status}
            </Text>
          ))}
          {item.copies.length === 0 && (
            <Text size="sm" c="dimmed">
              The library has no copy of this item yet.
            </Text>
          )}
          {item.waiting > 0 && (
            <Text size="sm" c="dimmed">
              {item.waiting} patron{item.waiting === 1 ? ' is' : 's are'} waiting for it.
            </Text>
          )}
        </Stack>
        {item.myLoanDueDate && (
          <Alert color="blue" variant="light" mb="sm">
            You have it on loan until {showDate(item.myLoanDueDate)}.
          </Alert>
        )}
        {mine && (
          <Alert color="violet" variant="light" mb="sm" data-testid="patron-my-reservation">
            {mine.status === 'READY'
              ? `A copy is held for you${mine.holdExpiryDate ? ` until ${showDate(mine.holdExpiryDate)}` : ''} – collect it at the library.`
              : `You reserved it: number ${mine.position} in the queue.`}
          </Alert>
        )}
        <ErrorAlert error={actionError} />
        {item.canReserve ? (
          <Button leftSection={<IconClockHour4 size={18} />} onClick={() => void reserve()} loading={busy}>
            Reserve
          </Button>
        ) : (
          !mine &&
          item.reserveRefusal && (
            <Text size="sm" c="dimmed" data-testid="reserve-refusal">
              {item.reserveRefusal} {item.reserveHint}
            </Text>
          )
        )}
      </Card>

      {(item.synopsis || details.some(([, v]) => v)) && (
        <Card withBorder padding="lg">
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" mb={item.synopsis ? 'sm' : 0}>
            {details
              .filter(([, v]) => v)
              .map(([label, value]) => (
                <Group key={label} gap="xs" wrap="nowrap">
                  <Text size="sm" c="dimmed" w={90}>
                    {label}
                  </Text>
                  <Text size="sm">{value}</Text>
                </Group>
              ))}
          </SimpleGrid>
          {item.synopsis && (
            <>
              <Text size="sm">{item.synopsis}</Text>
              {item.metadataSource && (
                <Text size="xs" c="dimmed" mt={4}>
                  Source: {SOURCE_LABEL[item.metadataSource]}
                </Text>
              )}
            </>
          )}
        </Card>
      )}
    </Stack>
  )
}
