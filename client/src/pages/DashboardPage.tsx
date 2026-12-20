import { useState } from 'react'
import {
  Anchor,
  Button,
  Card,
  Grid,
  Group,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  UnstyledButton,
} from '@mantine/core'
import { IconArrowBackUp, IconPlus, IconSearch, IconTransfer } from '@tabler/icons-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate } from 'react-router'
import { useMe } from '../auth/useAuth'
import { InstallAppCard } from '../components/InstallAppCard'
import { SystemStatusCard } from '../components/SystemStatusCard'
import { useToday } from '../hooks/useToday'
import { formatDateTime } from '../lib/format'
import { firstName, greeting } from '../lib/text'
import { daysBetween, dueText, isOverdue, showDate } from '../loans/loanRules'
import { byDueDate, copyLabel, loanRows } from '../loans/useLoans'
import { NOTIFICATION_COLOR, NOTIFICATION_LABEL } from '../notifications/types'
import { useNotifications } from '../notifications/useNotifications'
import { percent, positionText, totalOf } from '../progress/progressRules'
import { useInProgress } from '../progress/useProgress'
import { db } from '../sync/db'
import { useSyncEngine } from '../sync/useSync'
import { QuickLend, QuickReturn } from './dashboard/QuickActions'

/**
 * Dashboard (Figure 3.16): search and the quick actions "Add item", "Lend" and "Return"; the numbers of books, DVDs,
 * copies on loan, overdue loans and reservations; the loans due next and the newest notifications (FR-50 – FR-53).
 * "Current progress": the items in progress with their percentage (FR-61).
 */
export function DashboardPage() {
  const me = useMe()
  const navigate = useNavigate()
  const [hello] = useState(() => greeting(new Date().getHours()))
  const [query, setQuery] = useState('')
  const [lending, setLending] = useState(false)
  const [returning, setReturning] = useState(false)

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" gap="md">
        <div>
          <Title order={2}>
            {hello}, {firstName(me.user.name)}
          </Title>
          <Text c="dimmed">{me.library.name}</Text>
        </div>
        <Group gap="xs" wrap="wrap" style={{ flex: '1 1 420px', justifyContent: 'flex-end' }}>
          <form
            style={{ flex: '1 1 220px', maxWidth: 360 }}
            onSubmit={(e) => {
              e.preventDefault()
              navigate(query.trim() ? `/catalog?q=${encodeURIComponent(query.trim())}` : '/catalog')
            }}
          >
            <TextInput
              placeholder="Search title, author, ISBN…"
              leftSection={<IconSearch size={18} />}
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              aria-label="Search the catalog"
            />
          </form>
          <Button leftSection={<IconPlus size={18} />} component={Link} to="/catalog/new">
            Add item
          </Button>
          <Button variant="default" leftSection={<IconTransfer size={18} />} onClick={() => setLending(true)}>
            Lend
          </Button>
          <Button variant="default" leftSection={<IconArrowBackUp size={18} />} onClick={() => setReturning(true)}>
            Return
          </Button>
        </Group>
      </Group>

      <LibraryCounts />

      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <DueSoonCard />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Stack gap="lg">
            <NotificationsCard />
            <CurrentProgressCard />
          </Stack>
        </Grid.Col>
      </Grid>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        <SystemStatusCard />
        <InstallAppCard />
      </SimpleGrid>

      <QuickLend opened={lending} onClose={() => setLending(false)} />
      <QuickReturn opened={returning} onClose={() => setReturning(false)} />
    </Stack>
  )
}

/** The summary tiles of Figure 3.16; each leads to its view. */
function LibraryCounts() {
  const today = useToday()
  const counts = useLiveQuery(async () => {
    const items = await db.items.toArray()
    let onLoan = 0
    let overdue = 0
    await db.loans.each((l) => {
      if (l.returnDate) return
      onLoan++
      if (isOverdue(l, today)) overdue++
    })
    let ready = 0
    let waiting = 0
    await db.reservations.each((r) => {
      if (r.status === 'READY') ready++
      if (r.status === 'WAITING') waiting++
    })
    let openFines = 0
    await db.fines.each((f) => {
      if (f.status === 'UNPAID' || f.status === 'PARTIALLY_PAID') openFines++
    })
    return {
      books: items.filter((i) => i.kind === 'BOOK').length,
      dvds: items.filter((i) => i.kind === 'DVD').length,
      onLoan,
      overdue,
      ready,
      waiting,
      openFines,
    }
  }, [today])
  const tiles: { label: string; value?: number; note?: string; testId: string; to: string; alert?: boolean }[] = [
    { label: 'Books', value: counts?.books, testId: 'count-books', to: '/catalog?kind=BOOK' },
    { label: 'DVDs', value: counts?.dvds, testId: 'count-dvds', to: '/catalog?kind=DVD' },
    { label: 'On loan', value: counts?.onLoan, testId: 'count-on-loan', to: '/loans' },
    { label: 'Overdue', value: counts?.overdue, testId: 'count-overdue', to: '/loans?filter=OVERDUE', alert: !!counts?.overdue },
    {
      label: 'Reservations',
      value: counts && counts.waiting + counts.ready,
      note: counts?.ready ? `${counts.ready} ready` : undefined,
      testId: 'count-reservations',
      to: '/reservations',
    },
    { label: 'Open fines', value: counts?.openFines, testId: 'count-fines', to: '/fines' },
  ]
  return (
    <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="md" data-testid="library-counts">
      {tiles.map((t) => (
        <Card key={t.label} withBorder padding="md" data-testid={t.testId} component={Link} to={t.to}>
          <Text fz={28} fw={700} c={t.alert ? 'red.7' : 'navy.8'}>
            {t.value ?? '–'}
          </Text>
          <Text size="sm" c="dimmed">
            {t.label}
            {t.note && (
              <Text span size="xs" c="violet.7">
                {' '}
                · {t.note}
              </Text>
            )}
          </Text>
        </Card>
      ))}
    </SimpleGrid>
  )
}

/** The active loans due next (overdue ones first, in red) – Figure 3.16 "Due soon". */
function DueSoonCard() {
  const today = useToday()
  const rows = useLiveQuery(async () => {
    const active = (await db.loans.toArray()).filter((l) => !l.returnDate)
    return (await loanRows(db, active)).sort(byDueDate).slice(0, 8)
  }, [])
  return (
    <Card withBorder padding="lg" h="100%" data-testid="due-soon">
      <Group justify="space-between" mb="sm">
        <Title order={4}>Due soon</Title>
        <Anchor component={Link} to="/loans" size="sm">
          All loans
        </Anchor>
      </Group>
      {rows && rows.length === 0 ? (
        <Text size="sm" c="dimmed">
          No copy is on loan.
        </Text>
      ) : (
        <Table verticalSpacing="xs">
          <Table.Tbody>
            {(rows ?? []).map((r) => {
              const overdue = isOverdue(r.loan, today)
              const soon = !overdue && daysBetween(today, r.loan.dueDate) <= 2
              return (
                <Table.Tr key={r.loan.id} data-testid="due-soon-row">
                  <Table.Td>
                    <Anchor component={Link} to={`/catalog/${r.loan.mediaItemId}`} size="sm" fw={600} c="inherit">
                      {copyLabel(r)}
                    </Anchor>
                  </Table.Td>
                  <Table.Td>
                    <Anchor component={Link} to={`/patrons/${r.loan.patronId}`} size="sm" c="dimmed">
                      {r.patronName}
                    </Anchor>
                  </Table.Td>
                  <Table.Td ta="right">
                    <Text size="sm" c={overdue ? 'red.7' : soon ? 'orange.8' : undefined} fw={overdue ? 600 : undefined}>
                      {showDate(r.loan.dueDate)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {dueText(r.loan, today)}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )
            })}
          </Table.Tbody>
        </Table>
      )}
    </Card>
  )
}

/** The newest notifications (FR-53); a click opens what they are about and marks them as read. */
function NotificationsCard() {
  const list = useNotifications()
  const engine = useSyncEngine()
  const navigate = useNavigate()
  const shown = (list ?? []).slice(0, 5)
  return (
    <Card withBorder padding="lg" data-testid="dashboard-notifications">
      <Title order={4} mb="sm">
        Notifications
      </Title>
      {list && list.length === 0 ? (
        <Text size="sm" c="dimmed">
          No notifications yet.
        </Text>
      ) : (
        <Stack gap="sm">
          {shown.map((n) => (
            <UnstyledButton
              key={n.id}
              onClick={() => {
                if (!n.read) void engine.enqueue('MarkNotificationsRead', { ids: [n.id] })
                navigate(n.link)
              }}
              data-testid="dashboard-notification"
            >
              <Group gap="sm" wrap="nowrap" align="flex-start">
                <ThemeIcon size={10} radius="xl" color={NOTIFICATION_COLOR[n.type]} mt={6} variant={n.read ? 'light' : 'filled'} />
                <div>
                  <Text size="xs" fw={600} c={NOTIFICATION_COLOR[n.type]} tt="uppercase">
                    {NOTIFICATION_LABEL[n.type]}
                  </Text>
                  <Text size="sm" fw={n.read ? 400 : 600}>
                    {n.message}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatDateTime(n.createdOn)}
                  </Text>
                </div>
              </Group>
            </UnstyledButton>
          ))}
        </Stack>
      )}
    </Card>
  )
}

/** Figure 3.16 "Current progress": the items in progress with their percentage (FR-61), the last read first. */
function CurrentProgressCard() {
  const rows = useInProgress()
  const shown = (rows ?? []).slice(0, 5)
  return (
    <Card withBorder padding="lg" data-testid="current-progress">
      <Group justify="space-between" mb="sm">
        <Title order={4}>Currently reading / watching</Title>
        {rows && rows.length > 0 && (
          <Anchor component={Link} to="/catalog?progress=IN_PROGRESS" size="sm">
            All ({rows.length})
          </Anchor>
        )}
      </Group>
      {rows && rows.length === 0 ? (
        <Text size="sm" c="dimmed">
          Nothing in progress. Open a book or DVD and use “Log session”.
        </Text>
      ) : (
        <Stack gap="sm">
          {shown.map(({ item, progress }) => {
            const total = totalOf(item)
            const pct = total ? percent(progress.currentPosition, total) : 0
            return (
              <div key={item.id} data-testid="current-progress-row">
                <Group justify="space-between" gap="xs" wrap="nowrap">
                  <Anchor component={Link} to={`/catalog/${item.id}`} size="sm" fw={600} c="inherit" truncate>
                    {item.title}
                  </Anchor>
                  <Text size="sm" fw={700} c="blue.7">
                    {pct} %
                  </Text>
                </Group>
                <Progress value={pct} size="sm" mt={4} />
                <Text size="xs" c="dimmed" mt={2}>
                  {positionText(progress.currentPosition, total, item.kind)}
                </Text>
              </div>
            )
          })}
        </Stack>
      )}
    </Card>
  )
}
