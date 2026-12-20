import { useMemo } from 'react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  Center,
  CloseButton,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { IconMail, IconPhone, IconSearch, IconUserPlus } from '@tabler/icons-react'
import { Link, useSearchParams } from 'react-router'
import { useToday } from '../../hooks/useToday'
import { formatDate } from '../../lib/format'
import { useBlockedPatronIds } from '../../loans/useLoans'
import { initials } from '../../lib/text'
import { matchesPatron, usePatrons } from '../../patrons/usePatrons'
import { PATRON_STATUS_COLOR, PATRON_STATUS_LABEL, type Patron, type PatronStatus } from '../../patrons/types'
import { usePendingIds } from '../../sync/useSync'

type StatusFilter = 'ACTIVE' | 'DEACTIVATED' | 'ALL'

/** Boundary object PatronList (UC-2 step 1): search, status filter and "New patron". */
export function PatronsPage() {
  const patrons = usePatrons()
  const pending = usePendingIds()
  const blocked = useBlockedPatronIds(useToday())
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const status = (params.get('status') as StatusFilter | null) ?? 'ACTIVE'
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const result = useMemo(
    () => (patrons ?? []).filter((p) => (status === 'ALL' || p.status === status) && matchesPatron(p, query)),
    [patrons, status, query],
  )
  const count = (s: PatronStatus) => (patrons ?? []).filter((p) => p.status === s).length

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <div>
          <Title order={2} visibleFrom="sm">
            Patrons
          </Title>
          {patrons && (
            <Text c="dimmed" size="sm" data-testid="patron-count">
              {count('ACTIVE')} active · {count('DEACTIVATED')} deactivated
            </Text>
          )}
        </div>
        <Button component={Link} to="/patrons/new" leftSection={<IconUserPlus size={18} />}>
          New patron
        </Button>
      </Group>

      {!patrons ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : patrons.length === 0 ? (
        <Card withBorder padding="xl" data-testid="no-patrons">
          <Stack align="center" gap="xs">
            <Text fw={600}>No patrons yet</Text>
            <Text size="sm" c="dimmed" ta="center">
              Patrons are the people who borrow from your library. Add them with a name and an e-mail address or a
              phone number.
            </Text>
            <Button component={Link} to="/patrons/new" mt="xs" leftSection={<IconUserPlus size={18} />}>
              New patron
            </Button>
          </Stack>
        </Card>
      ) : (
        <>
          <Group gap="xs" wrap="wrap">
            <TextInput
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Search name, e-mail, phone…"
              leftSection={<IconSearch size={18} />}
              value={query}
              onChange={(e) => set('q', e.currentTarget.value)}
              rightSection={query ? <CloseButton aria-label="Clear search" onClick={() => set('q', null)} /> : null}
              aria-label="Search patrons"
            />
            <SegmentedControl
              value={status}
              onChange={(v) => set('status', v === 'ACTIVE' ? null : v)}
              data={[
                { value: 'ACTIVE', label: 'Active' },
                { value: 'DEACTIVATED', label: 'Deactivated' },
                { value: 'ALL', label: 'All' },
              ]}
              aria-label="Status"
            />
          </Group>
          {result.length === 0 ? (
            <Text c="dimmed" size="sm" data-testid="no-match">
              No patron matches. {status !== 'ALL' && 'Try “All” to include the other patrons.'}
            </Text>
          ) : (
            <Stack gap="xs">
              {result.map((p) => (
                <PatronCard key={p.id} patron={p} pending={pending.has(p.id)} blocked={blocked.has(p.id)} />
              ))}
            </Stack>
          )}
        </>
      )}
    </Stack>
  )
}

function PatronCard({ patron: p, pending, blocked }: { patron: Patron; pending: boolean; blocked: boolean }) {
  return (
    <UnstyledButton component={Link} to={`/patrons/${p.id}`} data-testid="patron-item">
      <Card withBorder padding="sm">
        <Group wrap="nowrap" gap="md">
          <Avatar color={p.status === 'ACTIVE' ? 'navy' : 'gray'} radius="xl">
            {initials(p.name)}
          </Avatar>
          <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
            <Text fw={600} truncate>
              {p.name}
            </Text>
            <Group gap="md" wrap="wrap">
              {p.email && (
                <Text size="sm" c="dimmed" truncate>
                  <IconMail size={14} style={{ verticalAlign: 'middle' }} /> {p.email}
                </Text>
              )}
              {p.phone && (
                <Text size="sm" c="dimmed">
                  <IconPhone size={14} style={{ verticalAlign: 'middle' }} /> {p.phone}
                </Text>
              )}
            </Group>
          </Stack>
          <Stack gap={4} align="flex-end">
            <Group gap={4} wrap="nowrap">
              {blocked && p.status === 'ACTIVE' && (
                <Badge variant="filled" color="red" size="sm">
                  Blocked
                </Badge>
              )}
              <Badge variant="light" color={PATRON_STATUS_COLOR[p.status]} size="sm">
                {PATRON_STATUS_LABEL[p.status]}
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" visibleFrom="sm">
              since {formatDate(`${p.registrationDate}T12:00:00`)}
            </Text>
            {pending && (
              <Badge variant="light" color="orange" size="sm">
                Not synchronised
              </Badge>
            )}
          </Stack>
        </Group>
      </Card>
    </UnstyledButton>
  )
}
