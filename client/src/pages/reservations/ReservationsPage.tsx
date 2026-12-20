import { useMemo } from 'react'
import { Anchor, Button, Card, Center, CloseButton, Group, Loader, SegmentedControl, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconBooks, IconSearch } from '@tabler/icons-react'
import { Link, useSearchParams } from 'react-router'
import { fold } from '../../catalog/search'
import { isOpen } from '../../reservations/reservationRules'
import { useAllReservationRows, type ReservationRow } from '../../reservations/useReservations'
import { ReservationList } from './ReservationList'

type Filter = 'OPEN' | 'READY' | 'HISTORY' | 'ALL'

/**
 * The Reservations view (NFR-3): the queues of the items (FR-36), copies held for patrons (FR-38), cancelling (FR-40)
 * and the history. New reservations start from the page of an item without an available copy (UC-11).
 */
export function ReservationsPage() {
  const rows = useAllReservationRows()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const filter = (params.get('filter') as Filter | null) ?? 'OPEN'
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const shown = useMemo(() => {
    const q = fold(query.trim())
    const matches = (r: ReservationRow) => !q || fold(r.title).includes(q) || fold(r.patronName).includes(q)
    return (rows ?? []).filter((r) => {
      const open = isOpen(r.reservation)
      const ok =
        filter === 'ALL' ||
        (filter === 'OPEN' && open) ||
        (filter === 'READY' && r.reservation.status === 'READY') ||
        (filter === 'HISTORY' && !open)
      return ok && matches(r)
    })
  }, [rows, filter, query])
  const waiting = (rows ?? []).filter((r) => r.reservation.status === 'WAITING').length
  const ready = (rows ?? []).filter((r) => r.reservation.status === 'READY').length

  return (
    <Stack gap="md">
      <div>
        <Title order={2} visibleFrom="sm">
          Reservations
        </Title>
        {rows && (
          <Text c="dimmed" size="sm" data-testid="reservation-count">
            {waiting} waiting · {ready} ready for pickup
          </Text>
        )}
      </div>

      {!rows ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : rows.length === 0 ? (
        <Card withBorder padding="xl" data-testid="no-reservations">
          <Stack align="center" gap="xs">
            <Text fw={600}>No reservations yet</Text>
            <Text size="sm" c="dimmed" ta="center">
              When no copy of an item is available, open the item in the catalog and choose “Reserve”.
            </Text>
            <Button component={Link} to="/catalog" mt="xs" leftSection={<IconBooks size={18} />}>
              Go to the catalog
            </Button>
          </Stack>
        </Card>
      ) : (
        <>
          <Group gap="xs" wrap="wrap">
            <TextInput
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Search title or patron…"
              leftSection={<IconSearch size={18} />}
              value={query}
              onChange={(e) => set('q', e.currentTarget.value)}
              rightSection={query ? <CloseButton aria-label="Clear search" onClick={() => set('q', null)} /> : null}
              aria-label="Search reservations"
            />
            <SegmentedControl
              value={filter}
              onChange={(v) => set('filter', v === 'OPEN' ? null : v)}
              data={[
                { value: 'OPEN', label: 'Open' },
                { value: 'READY', label: 'Ready' },
                { value: 'HISTORY', label: 'History' },
                { value: 'ALL', label: 'All' },
              ]}
              aria-label="Reservations to show"
            />
          </Group>
          <ReservationList
            rows={shown}
            empty={
              <Text c="dimmed" size="sm" data-testid="no-match">
                {filter === 'READY' && !query ? 'No copy is held for a patron.' : 'No reservation matches.'}{' '}
                {filter !== 'ALL' && (
                  <Anchor component="button" size="sm" onClick={() => set('filter', 'ALL')}>
                    Show all reservations
                  </Anchor>
                )}
              </Text>
            }
          />
        </>
      )}
    </Stack>
  )
}
