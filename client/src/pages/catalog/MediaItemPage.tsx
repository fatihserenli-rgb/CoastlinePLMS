import { useState } from 'react'
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Loader,
  Menu,
  Modal,
  Rating,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Timeline,
  Title,
} from '@mantine/core'
import { modals } from '@mantine/modals'
import {
  IconArrowBackUp,
  IconCheck,
  IconClockHour4,
  IconListDetails,
  IconDots,
  IconEdit,
  IconTransfer,
  IconWorldSearch,
  IconMapPinSearch,
  IconPlus,
  IconQuestionMark,
  IconTrash,
} from '@tabler/icons-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { whyItemNotRemovable, whyNotLosable, whyNotRemovable } from '../../catalog/copyRules'
import { localToday, validateCopy, type FieldErrors } from '../../catalog/rules'
import {
  CONDITION_LABEL,
  creatorOf,
  KIND_LABEL,
  STATUS_COLOR,
  STATUS_LABEL,
  type Copy,
  type CopyData,
  type MediaItem,
} from '../../catalog/types'
import { useCopiesOf, useCopyEvents, useMediaItem } from '../../catalog/useCatalog'
import { showRefusal } from '../../components/refusal'
import { useToday } from '../../hooks/useToday'
import { formatDate, formatDateTime } from '../../lib/format'
import { dueText, isActive, isOverdue } from '../../loans/loanRules'
import { useItemLoanRows, type LoanRow } from '../../loans/useLoans'
import { isOpen } from '../../reservations/reservationRules'
import { nextHold, useItemReservationRows, type ReservationRow } from '../../reservations/useReservations'
import { usePendingIds, useSyncEngine } from '../../sync/useSync'
import { LendDialog } from '../loans/LendDialog'
import { LoanList } from '../loans/LoanList'
import { ReturnDialog } from '../loans/ReturnDialog'
import { ReservationList } from '../reservations/ReservationList'
import { ReserveDialog } from '../reservations/ReserveDialog'
import { CopyFields } from './CopyFields'
import { ListFormDialog } from '../lists/ListDialogs'
import { listsWith, useLists } from '../../lists/useLists'
import { OnlineDetails } from './OnlineDetails'
import { ProgressCard } from '../progress/ProgressCard'

/**
 * The data of a media item, its copies with their current borrowers, the loan history and the history of the copies
 * (FR-20, FR-34, FR-35); lending and returning a copy (UC-7, UC-8); the reservation queue and reserving (UC-11,
 * FR-36 – FR-40); removal (UC-5, FR-16, FR-17); the reading or viewing progress (UC-15).
 */
export function MediaItemPage() {
  const { id } = useParams()
  const item = useMediaItem(id)
  const copies = useCopiesOf(id)
  const pending = usePendingIds()
  const engine = useSyncEngine()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Copy | 'new' | null>(() => (params.get('addCopy') ? 'new' : null))
  const [lending, setLending] = useState<{ copy: Copy; number: number } | null>(null)
  const [returning, setReturning] = useState<LoanRow | null>(null)
  const [reserving, setReserving] = useState<{ patronId?: string } | null>(null)
  const loans = useItemLoanRows(id)
  const reservations = useItemReservationRows(id)
  const today = useToday()

  if (item === undefined || copies === undefined || loans === undefined || reservations === undefined) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  if (item === null) {
    return (
      <Stack>
        <Alert color="red">This item is not in the catalog (any more).</Alert>
        <Anchor component={Link} to="/catalog">
          Back to the catalog
        </Anchor>
      </Stack>
    )
  }

  // the active loan of each copy (FR-20: current borrowers) and the reservation a copy is held for (FR-38)
  const loanOf = new Map(loans.filter((r) => isActive(r.loan)).map((r) => [r.loan.copyId, r]))
  const holdOf = new Map(
    reservations.filter((r) => r.reservation.status === 'READY').map((r) => [r.reservation.copyId ?? '', r]),
  )
  const openReservations = reservations.filter((r) => isOpen(r.reservation)).length
  // UC-11: reserving is offered when no copy is available (2a: otherwise lend)
  const canReserve = !copies.some((c) => c.status === 'AVAILABLE')

  const closeEditor = () => {
    setEditing(null)
    if (params.get('addCopy')) setParams({}, { replace: true })
  }

  const removeItem = () => {
    const refusal = whyItemNotRemovable(item, copies, openReservations)
    if (refusal) return showRefusal(refusal)
    modals.openConfirmModal({
      title: `Remove “${item.title}”?`,
      children: (
        <Text size="sm">
          The item and its {copies.length} cop{copies.length === 1 ? 'y' : 'ies'} are removed from the catalog on all
          your devices.
        </Text>
      ),
      labels: { confirm: 'Remove', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        // FR-16: the item also leaves its lists
        const listIds = (await listsWith(item.id)).map((l) => l.id)
        await engine.enqueue('RemoveMediaItem', { id: item.id, copyIds: copies.map((c) => c.id), listIds })
        navigate('/catalog', { replace: true })
      },
    })
  }

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-start">
        <div>
          <Group gap="xs">
            <Badge variant="light" color="gray">
              {KIND_LABEL[item.kind]}
            </Badge>
            {pending.has(item.id) && (
              <Badge variant="light" color="orange" data-testid="not-synced">
                Not synchronised
              </Badge>
            )}
          </Group>
          <Title order={2} mt={4}>
            {item.title}
          </Title>
          {creatorOf(item) && <Text c="dimmed">{creatorOf(item)}</Text>}
          <MyRating item={item} />
        </div>
        <Group gap="xs">
          <Button variant="light" leftSection={<IconEdit size={18} />} component={Link} to={`/catalog/${item.id}/edit`}>
            Edit
          </Button>
          <Button
            variant="subtle"
            leftSection={<IconWorldSearch size={18} />}
            component={Link}
            to={`/catalog/${item.id}/edit?lookup=1`}
          >
            Refresh info
          </Button>
          <Button variant="subtle" color="red" leftSection={<IconTrash size={18} />} onClick={removeItem}>
            Remove
          </Button>
        </Group>
      </Group>

      {item.onlineMetadata && (
        <Card withBorder padding="lg">
          <OnlineDetails metadata={item.onlineMetadata} title={item.title} />
        </Card>
      )}

      <Card withBorder padding="lg">
        <Details item={item} />
      </Card>

      <ProgressCard item={item} />

      <ItemLists itemId={item.id} title={item.title} />

      <Card withBorder padding="lg">
        <Group justify="space-between" mb="sm">
          <Group gap="xs" align="baseline">
            <Title order={4}>Copies ({copies.length})</Title>
            <Text size="sm" c="dimmed" data-testid="copies-summary">
              {copySummary(copies)}
            </Text>
          </Group>
          <Group gap="xs">
            {canReserve && (
              <Button
                size="xs"
                variant="light"
                color="violet"
                leftSection={<IconClockHour4 size={16} />}
                onClick={() => setReserving({})}
              >
                Reserve
              </Button>
            )}
            <Button size="xs" leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
              Add copy
            </Button>
          </Group>
        </Group>
        <Table.ScrollContainer minWidth={720}>
          <Table verticalSpacing="xs" data-testid="copies-table">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>#</Table.Th>
                <Table.Th>Shelf</Table.Th>
                <Table.Th>Condition</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>Borrower</Table.Th>
                <Table.Th>Acquired</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {copies.map((c, i) => (
                <Table.Tr key={c.id} data-testid="copy-row">
                  <Table.Td>{i + 1}</Table.Td>
                  <Table.Td>{c.shelfLocation ?? '–'}</Table.Td>
                  <Table.Td>{CONDITION_LABEL[c.condition]}</Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={STATUS_COLOR[c.status]}>
                      {STATUS_LABEL[c.status]}
                    </Badge>
                  </Table.Td>
                  <Table.Td data-testid="borrower">
                    <Borrower row={loanOf.get(c.id)} hold={holdOf.get(c.id)} today={today} />
                  </Table.Td>
                  <Table.Td>{c.acquisitionDate ? formatDate(c.acquisitionDate + 'T00:00:00') : '–'}</Table.Td>
                  <Table.Td ta="right">
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      {(c.status === 'AVAILABLE' || c.status === 'HELD') && (
                        <Button
                          size="xs"
                          variant="light"
                          leftSection={<IconTransfer size={14} />}
                          onClick={() => setLending({ copy: c, number: i + 1 })}
                          aria-label={`Lend copy ${i + 1}`}
                        >
                          Lend
                        </Button>
                      )}
                      {loanOf.has(c.id) && (
                        <Button
                          size="xs"
                          variant="light"
                          leftSection={<IconArrowBackUp size={14} />}
                          onClick={() => setReturning(loanOf.get(c.id)!)}
                          aria-label={`Return copy ${i + 1}`}
                        >
                          Return
                        </Button>
                      )}
                      <CopyMenu copy={c} number={i + 1} onEdit={() => setEditing(c)} />
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>

      <Card withBorder padding="lg" data-testid="item-loans">
        <Title order={4} mb="md">
          Loans
        </Title>
        <LoanList
          rows={loans}
          hide="item"
          empty={
            <Text size="sm" c="dimmed">
              No loans yet. Use “Lend” next to an available copy.
            </Text>
          }
        />
      </Card>

      <Card withBorder padding="lg" data-testid="item-reservations">
        <Group justify="space-between" mb="md" align="baseline">
          <Title order={4}>Reservations</Title>
          {openReservations > 0 && (
            <Text size="sm" c="dimmed" data-testid="queue-summary">
              {reservations.filter((r) => r.reservation.status === 'WAITING').length} waiting
            </Text>
          )}
        </Group>
        <ReservationList
          rows={reservations}
          hide="item"
          empty={
            <Text size="sm" c="dimmed">
              {canReserve
                ? 'Nobody is waiting. Use “Reserve” to put a patron in the queue.'
                : 'No reservations. An item can be reserved when no copy is available.'}
            </Text>
          }
        />
      </Card>

      <History copies={copies} />

      {lending && (
        <LendDialog
          item={item}
          copy={lending.copy}
          copyNumber={lending.number}
          opened
          onClose={() => setLending(null)}
          onReserve={(patronId) => setReserving({ patronId })}
        />
      )}
      {reserving && (
        <ReserveDialog item={item} opened patronId={reserving.patronId} onClose={() => setReserving(null)} />
      )}
      <ReturnDialog row={returning} onClose={() => setReturning(null)} />

      <Modal
        opened={editing !== null}
        onClose={closeEditor}
        title={editing === 'new' ? 'Add copy' : 'Edit copy'}
        size="lg"
      >
        {editing !== null && (
          <CopyEditor itemId={item.id} copy={editing === 'new' ? undefined : editing} onDone={closeEditor} />
        )}
      </Modal>
    </Stack>
  )
}

/** The librarian's own rating, 1 – 5 stars (FR-58: lists can be sorted by it; FR-63). */
function MyRating({ item }: { item: MediaItem }) {
  const engine = useSyncEngine()
  const set = (personalRating: number | null) =>
    void engine.enqueue('UpdateMediaItem', { id: item.id, changes: { personalRating } })
  return (
    <Group gap="xs" mt={4} data-testid="my-rating">
      <Text size="sm" c="dimmed">
        My rating
      </Text>
      <Rating value={item.personalRating ?? 0} onChange={(v) => set(v)} aria-label="My rating" />
      {item.personalRating ? (
        <Anchor component="button" size="xs" c="dimmed" onClick={() => set(null)}>
          clear
        </Anchor>
      ) : null}
    </Group>
  )
}

/** FR-56: the custom lists of the item; "Add to list" adds it to (or removes it from) a list, or to a new one. */
function ItemLists({ itemId, title }: { itemId: string; title: string }) {
  const lists = useLists()
  const engine = useSyncEngine()
  const [creating, setCreating] = useState(false)
  if (!lists) return null
  const mine = lists.filter((l) => l.entries.some((e) => e.mediaItemId === itemId))
  const toggle = (listId: string, inList: boolean) =>
    void engine.enqueue(
      inList ? 'RemoveFromList' : 'AddToList',
      inList ? { id: listId, mediaItemId: itemId } : { id: listId, mediaItemIds: [itemId] },
    )
  return (
    <Card withBorder padding="lg" data-testid="item-lists">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Lists</Title>
        <Menu position="bottom-end" withinPortal closeOnItemClick={false}>
          <Menu.Target>
            <Button size="xs" variant="light" leftSection={<IconListDetails size={16} />}>
              Add to list
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {lists.map((l) => {
              const inList = mine.includes(l)
              return (
                <Menu.Item
                  key={l.id}
                  leftSection={inList ? <IconCheck size={16} /> : <span style={{ width: 16 }} />}
                  onClick={() => toggle(l.id, inList)}
                >
                  {l.name}
                </Menu.Item>
              )
            })}
            {lists.length > 0 && <Menu.Divider />}
            <Menu.Item leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
              New list…
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
      {mine.length === 0 ? (
        <Text size="sm" c="dimmed">
          “{title}” is in no list yet.
        </Text>
      ) : (
        <Group gap="xs">
          {mine.map((l) => (
            <Badge key={l.id} variant="light" component={Link} to={`/lists/${l.id}`} style={{ cursor: 'pointer' }}>
              {l.name}
            </Badge>
          ))}
        </Group>
      )}
      <ListFormDialog
        opened={creating}
        onClose={() => setCreating(false)}
        onCreated={(id) => void engine.enqueue('AddToList', { id, mediaItemIds: [itemId] })}
      />
    </Card>
  )
}

/** FR-20: who has the copy and until when – or for whom it is held (FR-38). */
function Borrower({ row, hold, today }: { row: LoanRow | undefined; hold: ReservationRow | undefined; today: string }) {
  if (!row && hold) {
    const expiry = hold.reservation.holdExpiryDate
    return (
      <Stack gap={0}>
        <Text size="sm">
          Held for{' '}
          <Anchor component={Link} to={`/patrons/${hold.reservation.patronId}`} size="sm">
            {hold.patronName}
          </Anchor>
        </Text>
        {expiry && (
          <Text size="xs" c={today > expiry ? 'orange' : 'dimmed'}>
            {today > expiry ? 'hold expired' : 'until'} {formatDate(expiry + 'T12:00:00')}
          </Text>
        )}
      </Stack>
    )
  }
  if (!row) return <>–</>
  return (
    <Stack gap={0}>
      <Anchor component={Link} to={`/patrons/${row.loan.patronId}`} size="sm">
        {row.patronName}
      </Anchor>
      <Text size="xs" c={isOverdue(row.loan, today) ? 'red' : 'dimmed'}>
        {dueText(row.loan, today)}
      </Text>
    </Stack>
  )
}

function CopyMenu({ copy, number, onEdit }: { copy: Copy; number: number; onEdit: () => void }) {
  const engine = useSyncEngine()
  const today = useToday()
  // decision 7: a found copy is held for the first waiting patron
  const found = async () =>
    void engine.enqueue('MarkCopyFound', { id: copy.id, holdFor: await nextHold(copy.mediaItemId, today) })
  const remove = () => {
    const refusal = whyNotRemovable(copy)
    if (refusal) return showRefusal(refusal)
    modals.openConfirmModal({
      title: `Remove copy #${number}?`,
      children: <Text size="sm">The copy is removed from the catalog. Its history is kept.</Text>,
      labels: { confirm: 'Remove', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => void engine.enqueue('RemoveCopy', { id: copy.id }),
    })
  }
  const lost = () => {
    const refusal = whyNotLosable(copy)
    if (refusal) return showRefusal(refusal)
    modals.openConfirmModal({
      title: `Record copy #${number} as lost?`,
      children: <Text size="sm">The copy can no longer be lent. You can mark it as found later.</Text>,
      labels: { confirm: 'Record as lost', cancel: 'Cancel' },
      onConfirm: () => void engine.enqueue('MarkCopyLost', { id: copy.id }),
    })
  }
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label={`Actions for copy ${number}`}>
          <IconDots size={18} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconEdit size={16} />} onClick={onEdit}>
          Edit
        </Menu.Item>
        {copy.status === 'LOST' ? (
          <Menu.Item leftSection={<IconMapPinSearch size={16} />} onClick={() => void found()}>
            Mark as found
          </Menu.Item>
        ) : (
          <Menu.Item leftSection={<IconQuestionMark size={16} />} onClick={lost}>
            Mark as lost
          </Menu.Item>
        )}
        <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={remove}>
          Remove
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}

/** FR-34, FR-35: what happened to the copies of this item. */
function History({ copies }: { copies: Copy[] }) {
  const events = useCopyEvents(copies.map((c) => c.id))
  const numberOf = new Map(copies.map((c, i) => [c.id, i + 1]))
  return (
    <Card withBorder padding="lg" data-testid="history">
      <Title order={4} mb="md">
        History
      </Title>
      {!events || events.length === 0 ? (
        <Text size="sm" c="dimmed">
          No entries yet. They appear after the next synchronisation.
        </Text>
      ) : (
        <Timeline bulletSize={12} lineWidth={2}>
          {events.slice(0, 30).map((e) => (
            <Timeline.Item key={e.id} title={<Text size="sm">{e.description}</Text>}>
              <Text size="xs" c="dimmed">
                Copy #{numberOf.get(e.copyId) ?? '–'} · {formatDateTime(e.occurredAt)}
              </Text>
            </Timeline.Item>
          ))}
        </Timeline>
      )}
    </Card>
  )
}

function Details({ item }: { item: MediaItem }) {
  const rows: [string, string | null][] =
    item.kind === 'BOOK'
      ? [
          ['ISBN', item.isbn],
          ['Publisher', item.publisher],
          ['Publication year', item.year?.toString() ?? null],
          ['Pages', item.pageCount?.toString() ?? null],
        ]
      : [
          ['Studio', item.studio],
          ['Release year', item.year?.toString() ?? null],
          ['Runtime', item.runtimeMinutes ? `${item.runtimeMinutes} min` : null],
          ['Disc format', item.discFormat],
        ]
  rows.push(
    ['Genre', item.genre],
    ['Language', item.language],
    ['Tags', item.tags.length ? item.tags.join(', ') : null],
    ['Low-stock threshold', item.lowStockThreshold ? String(item.lowStockThreshold) : null],
  )
  const filled = rows.filter(([, v]) => v)
  if (filled.length === 0 && !item.notes) {
    return (
      <Text size="sm" c="dimmed">
        No further details. Use “Edit” to add them.
      </Text>
    )
  }
  return (
    <Stack gap="sm">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {filled.map(([label, value]) => (
          <Group key={label} gap="xs" wrap="nowrap">
            <Text size="sm" c="dimmed" w={140}>
              {label}
            </Text>
            <Text size="sm">{value}</Text>
          </Group>
        ))}
      </SimpleGrid>
      {item.notes && (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {item.notes}
        </Text>
      )}
    </Stack>
  )
}

function CopyEditor({ itemId, copy, onDone }: { itemId: string; copy?: Copy; onDone: () => void }) {
  const engine = useSyncEngine()
  const [value, setValue] = useState<CopyData>(
    copy
      ? { shelfLocation: copy.shelfLocation, condition: copy.condition, acquisitionDate: copy.acquisitionDate }
      : { shelfLocation: null, condition: 'GOOD', acquisitionDate: localToday() },
  )
  const [triedToSave, setTriedToSave] = useState(false)
  const errors: FieldErrors = triedToSave ? validateCopy(value) : {}

  const save = async () => {
    setTriedToSave(true)
    if (Object.keys(validateCopy(value)).length) return
    const data = { ...value, shelfLocation: value.shelfLocation?.trim() || null }
    if (copy) {
      const changes: Partial<CopyData> = {}
      for (const k of ['shelfLocation', 'condition', 'acquisitionDate'] as const) {
        if (data[k] !== copy[k]) Object.assign(changes, { [k]: data[k] })
      }
      if (Object.keys(changes).length) await engine.enqueue('UpdateCopy', { id: copy.id, changes })
    } else {
      await engine.enqueue('AddCopy', { id: crypto.randomUUID(), mediaItemId: itemId, ...data })
    }
    onDone()
  }

  return (
    <Stack gap="md">
      <CopyFields value={value} onChange={setValue} errors={errors} />
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => void save()}>Save</Button>
      </Group>
    </Stack>
  )
}

/** "2 available · 1 lost" */
function copySummary(copies: Copy[]): string {
  const n = (status: Copy['status']) => copies.filter((c) => c.status === status).length
  return [
    `${n('AVAILABLE')} available`,
    n('ON_LOAN') ? `${n('ON_LOAN')} on loan` : null,
    n('HELD') ? `${n('HELD')} held` : null,
    n('LOST') ? `${n('LOST')} lost` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
