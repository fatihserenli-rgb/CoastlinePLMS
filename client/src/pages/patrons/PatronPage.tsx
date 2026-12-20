import {
  Alert,
  Anchor,
  Avatar,
  Badge,
  Button,
  Card,
  Center,
  Group,
  List,
  Loader,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconEdit, IconHistory, IconTrash, IconUserCheck, IconUserOff } from '@tabler/icons-react'
import { Link, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { useToday } from '../../hooks/useToday'
import { formatDate } from '../../lib/format'
import { initials } from '../../lib/text'
import { unpaidTotal } from '../../fines/fineRules'
import { fineLabel, usePatronFineRows } from '../../fines/useFines'
import { formatAmount } from '../../lib/format'
import { blockedBecause, isActive, isBlocked, showDate, standingOf, unblockHint } from '../../loans/loanRules'
import { copyLabel, usePatronLoanRows } from '../../loans/useLoans'
import { usePatronReservationRows } from '../../reservations/useReservations'
import { deactivationRefusal, erasureRefusal, isErased, type OpenObligations } from '../../patrons/patronRules'
import { PATRON_STATUS_COLOR, PATRON_STATUS_LABEL, type Patron } from '../../patrons/types'
import { usePatron } from '../../patrons/usePatrons'
import { db } from '../../sync/db'
import { usePendingIds, useSyncEngine } from '../../sync/useSync'
import { FineList } from '../fines/FineList'
import { PatronLoginCard } from './PatronLoginCard'
import { LoanList } from '../loans/LoanList'
import { ReservationList } from '../reservations/ReservationList'

/**
 * The details of a patron with the loans and the loan history (FR-35), reservations (UC-11), fines with payments and
 * waivers (UC-12), deactivation and reactivation (UC-2 step 5, FR-6, FR-7). Blocked is derived from overdue loans and
 * unpaid fines above the blocking threshold (FR-44, decision 6).
 */
export function PatronPage() {
  const { id } = useParams()
  const patron = usePatron(id)
  const loans = usePatronLoanRows(id)
  const reservations = usePatronReservationRows(id)
  const fines = usePatronFineRows(id)
  const policy = useLiveQuery(() => db.policy.toCollection().first(), [])
  const today = useToday()
  const pending = usePendingIds()
  const engine = useSyncEngine()

  if (patron === undefined || loans === undefined || reservations === undefined || fines === undefined) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  if (patron === null) {
    return (
      <Alert color="red" title="Patron not found">
        The patron may not be synchronised to this device yet. <Anchor component={Link} to="/patrons">Back to the list</Anchor>
      </Alert>
    )
  }

  const unpaid = unpaidTotal(fines.map((r) => r.fine))
  const standing = standingOf(
    patron,
    loans.map((r) => r.loan),
    today,
    { unpaidFines: unpaid, blockingThreshold: policy?.blockingThreshold ?? Infinity },
  )
  const active = loans.filter((r) => isActive(r.loan))
  const openFines = fines.filter((r) => r.fine.status === 'UNPAID' || r.fine.status === 'PARTIALLY_PAID')
  // FR-7: what the patron still has
  const open: OpenObligations = {
    loans: active.map((r) => `${copyLabel(r)}, due ${showDate(r.loan.dueDate)}`),
    fines: openFines.map((r) => `${fineLabel(r)}: ${formatAmount(r.fine.outstandingAmount)} outstanding`),
  }

  const deactivate = () => {
    const refusal = deactivationRefusal(patron.name, open)
    if (refusal) {
      modals.open({
        title: 'Not possible',
        children: <RefusalText message={refusal} open={open} />,
      })
      return
    }
    modals.openConfirmModal({
      title: `Deactivate ${patron.name}?`,
      children: (
        <Text size="sm">
          A deactivated patron cannot borrow or reserve; open reservations are cancelled. The details and the loan
          history are kept, and the patron can be reactivated at any time.
        </Text>
      ),
      labels: { confirm: 'Deactivate', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => void engine.enqueue('DeactivatePatron', { id: patron.id }),
    })
  }
  const reactivate = () => void engine.enqueue('ReactivatePatron', { id: patron.id })
  const erased = isErased(patron)
  /** NFR-26 (KVKK): the personal data of a patron who no longer borrows. */
  const erase = () => {
    const refusal = erasureRefusal(patron.name, open)
    if (refusal) {
      modals.open({ title: 'Not possible yet', children: <RefusalText message={refusal} open={open} /> })
      return
    }
    modals.openConfirmModal({
      title: `Delete the personal data of ${patron.name}?`,
      children: (
        <Text size="sm">
          The name, e-mail address and phone number are deleted on all devices; the history and the notifications no
          longer name the patron. The loans stay for the statistics as loans of “Deleted patron”. This cannot be undone.
          (Automatic backups that still contain the data are replaced within seven days.)
        </Text>
      ),
      labels: { confirm: 'Delete personal data', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => void engine.enqueue('ErasePatron', { id: patron.id }),
    })
  }

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-start">
        <Group gap="md" wrap="nowrap">
          <Avatar size="lg" radius="xl" color={patron.status === 'ACTIVE' ? 'navy' : 'gray'}>
            {initials(patron.name)}
          </Avatar>
          <div>
            <Title order={2}>{patron.name}</Title>
            <Group gap="xs" mt={4}>
              <Badge variant="light" color={PATRON_STATUS_COLOR[patron.status]} data-testid="patron-status">
                {PATRON_STATUS_LABEL[patron.status]}
              </Badge>
              {patron.status === 'ACTIVE' && isBlocked(standing) && (
                <Badge variant="filled" color="red" data-testid="patron-blocked">
                  Blocked
                </Badge>
              )}
              {pending.has(patron.id) && (
                <Badge variant="light" color="orange">
                  Not synchronised
                </Badge>
              )}
            </Group>
          </div>
        </Group>
        <Group gap="xs">
          <Button variant="light" leftSection={<IconEdit size={18} />} component={Link} to={`/patrons/${patron.id}/edit`}>
            Edit
          </Button>
          <Button
            variant="subtle"
            leftSection={<IconHistory size={18} />}
            component={Link}
            to={`/reports/patron?patron=${patron.id}`}
          >
            History report
          </Button>
          {patron.status === 'ACTIVE' ? (
            <Button variant="subtle" color="red" leftSection={<IconUserOff size={18} />} onClick={deactivate}>
              Deactivate
            </Button>
          ) : erased ? null : (
            <>
              <Button variant="subtle" color="teal" leftSection={<IconUserCheck size={18} />} onClick={reactivate}>
                Reactivate
              </Button>
              <Button variant="subtle" color="red" leftSection={<IconTrash size={18} />} onClick={erase}>
                Delete personal data
              </Button>
            </>
          )}
        </Group>
      </Group>

      {patron.status === 'DEACTIVATED' && (
        <Alert color="gray" variant="light" data-testid="deactivated-note">
          {erased
            ? 'The personal data of this patron was deleted (KVKK). The loans are kept without the person.'
            : 'This patron is deactivated and cannot borrow or reserve. The history is kept. If the patron will not borrow again, you can delete the personal data.'}
        </Alert>
      )}

      <Card withBorder padding="lg">
        <Details patron={patron} />
      </Card>

      {!erased && <PatronLoginCard patron={patron} />}

      {isBlocked(standing) && (
        <Alert color="red" variant="light" data-testid="blocked-note">
          {patron.name} is blocked: {blockedBecause(standing)}. A blocked patron cannot borrow or renew.{' '}
          {unblockHint(standing)}
        </Alert>
      )}

      <Card withBorder padding="lg" data-testid="patron-loans">
        <Group justify="space-between" mb="md" align="baseline">
          <Title order={4}>Loans</Title>
          {policy && (
            <Text size="sm" c="dimmed" data-testid="loan-allowance">
              {standing.activeLoans} of {policy.borrowingLimit} allowed loans
            </Text>
          )}
        </Group>
        <LoanList
          rows={loans}
          hide="patron"
          empty={
            <Text size="sm" c="dimmed">
              No loans yet. To lend a copy, open the item in the catalog and choose “Lend”.
            </Text>
          }
        />
      </Card>

      <Card withBorder padding="lg" data-testid="patron-fines">
        <Group justify="space-between" mb="md" align="baseline">
          <Title order={4}>Fines</Title>
          {policy && (
            <Text size="sm" c={unpaid > 0 ? 'red.8' : 'dimmed'} data-testid="fine-total">
              {unpaid > 0 ? `${formatAmount(unpaid)} unpaid` : 'Nothing unpaid'} · blocking threshold{' '}
              {formatAmount(policy.blockingThreshold)}
            </Text>
          )}
        </Group>
        <FineList
          rows={fines}
          hide="patron"
          empty={
            <Text size="sm" c="dimmed">
              No fines.
            </Text>
          }
        />
      </Card>

      <Card withBorder padding="lg" data-testid="patron-reservations">
        <Title order={4} mb="md">
          Reservations
        </Title>
        <ReservationList
          rows={reservations}
          hide="patron"
          empty={
            <Text size="sm" c="dimmed">
              No reservations. To reserve an item that has no available copy, open it in the catalog and choose
              “Reserve”.
            </Text>
          }
        />
      </Card>
    </Stack>
  )
}

function Details({ patron: p }: { patron: Patron }) {
  const rows: [string, React.ReactNode][] = [
    ['E-mail', p.email ? <Anchor key="email" href={`mailto:${p.email}`}>{p.email}</Anchor> : '–'],
    ['Phone', p.phone ? <Anchor key="phone" href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>{p.phone}</Anchor> : '–'],
    ['Patron since', formatDate(`${p.registrationDate}T12:00:00`)],
  ]
  return (
    <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
      {rows.map(([label, value]) => (
        <Stack key={label} gap={0}>
          <Text size="sm" c="dimmed">
            {label}
          </Text>
          <Text size="sm">{value}</Text>
        </Stack>
      ))}
    </SimpleGrid>
  )
}

/** FR-7: the refusal lists the open loans and fines. */
export function RefusalText({ message, open }: { message: string; open: OpenObligations }) {
  return (
    <Alert color="red" variant="light" data-testid="refusal">
      <Text size="sm" fw={600}>
        {message}
      </Text>
      <List size="sm" mt="xs">
        {open.loans.map((l) => (
          <List.Item key={l}>Loan: {l}</List.Item>
        ))}
        {open.fines.map((f) => (
          <List.Item key={f}>Fine: {f}</List.Item>
        ))}
      </List>
      <Text size="sm" mt="xs">
        Record the return of the loans and the payment (or waiver) of the fines first.
      </Text>
    </Alert>
  )
}
