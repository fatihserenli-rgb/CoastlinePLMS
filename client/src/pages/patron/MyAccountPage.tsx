import { useState } from 'react'
import { Alert, Anchor, Badge, Button, Card, Center, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import { IconRefresh } from '@tabler/icons-react'
import { Link } from 'react-router'
import { ErrorAlert } from '../../components/ErrorAlert'
import { formatAmount } from '../../lib/format'
import { api } from '../../lib/http'
import { showDate } from '../../loans/loanRules'
import { usePatronApi, type MyAccount, type MyLoan, type MyReservation } from './patronApi'

/**
 * UC-20 View My Account (FR-8): the patron's active loans with due dates, reservations with their place in the queue,
 * and fines; renewing a loan (UC-10) and cancelling a reservation (UC-11 3a).
 */
export function MyAccountPage() {
  const { data: account, error, reload } = usePatronApi<MyAccount>('/api/patron/account')
  if (!account) {
    return error ? (
      <ErrorAlert error={error} />
    ) : (
      <Center py="xl">
        <Loader />
      </Center>
    )
  }
  return (
    <Stack gap="lg">
      <div>
        <Title order={2}>My account</Title>
        <Text c="dimmed">
          {account.name} · {account.libraryName}
        </Text>
      </div>
      {account.status === 'DEACTIVATED' && (
        <Alert color="gray" variant="light">
          Your patron account is deactivated: you cannot borrow or reserve. Please contact the library.
        </Alert>
      )}
      {account.blocked && (
        <Alert color="red" variant="light" title="Your account is blocked" data-testid="my-blocked">
          {account.blockedBecause}. You cannot borrow or renew until the overdue items are returned and the fines are
          paid.
        </Alert>
      )}
      <ErrorAlert error={error} />

      <Card withBorder padding="lg" data-testid="my-loans">
        <Title order={4} mb="sm">
          Loans ({account.loans.length})
        </Title>
        {account.loans.length === 0 ? (
          <Text size="sm" c="dimmed">
            You have nothing on loan.
          </Text>
        ) : (
          <Stack gap="md">
            {account.loans.map((l) => (
              <LoanRow key={l.id} loan={l} onChange={reload} />
            ))}
          </Stack>
        )}
      </Card>

      <Card withBorder padding="lg" data-testid="my-reservations">
        <Title order={4} mb="sm">
          Reservations ({account.reservations.length})
        </Title>
        {account.reservations.length === 0 ? (
          <Text size="sm" c="dimmed">
            No reservations. Find an item in the{' '}
            <Anchor component={Link} to="/my/catalog" size="sm">
              catalog
            </Anchor>{' '}
            and reserve it when no copy is available.
          </Text>
        ) : (
          <Stack gap="md">
            {account.reservations.map((r) => (
              <ReservationRow key={r.id} reservation={r} onChange={reload} />
            ))}
          </Stack>
        )}
      </Card>

      <Card withBorder padding="lg" data-testid="my-fines">
        <Group justify="space-between" mb="sm">
          <Title order={4}>Fines</Title>
          {account.owed > 0 && (
            <Text fw={700} c="red.7" data-testid="my-owed">
              {account.owedText} to pay
            </Text>
          )}
        </Group>
        {account.fines.length === 0 ? (
          <Text size="sm" c="dimmed">
            You have no unpaid fines.
          </Text>
        ) : (
          <Stack gap="xs">
            {account.fines.map((f) => (
              <Group key={f.id} justify="space-between" wrap="nowrap" data-testid="my-fine">
                <div>
                  <Text size="sm">{f.description}</Text>
                  <Text size="xs" c="dimmed">
                    {showDate(f.issueDate)} · {f.status.toLowerCase()}
                  </Text>
                </div>
                <Text size="sm" fw={600} ta="right">
                  {formatAmount(f.outstanding)}
                  {f.outstanding !== f.amount && (
                    <Text span size="xs" c="dimmed">
                      {' '}
                      of {formatAmount(f.amount)}
                    </Text>
                  )}
                </Text>
              </Group>
            ))}
            <Text size="xs" c="dimmed">
              Fines are paid at the library.
            </Text>
          </Stack>
        )}
      </Card>
    </Stack>
  )
}

/** UC-10 by the patron: renews at once, or says why not (FR-33). */
function LoanRow({ loan, onChange }: { loan: MyLoan; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const renew = async () => {
    setBusy(true)
    setError(null)
    try {
      await api(`/api/patron/loans/${loan.id}/renew`, { method: 'POST', body: {} })
      notifications.show({
        color: 'teal',
        title: 'Loan renewed',
        message: `“${loan.title}” is now due on ${loan.dueAfterRenewal ? showDate(loan.dueAfterRenewal) : 'a later date'}.`,
      })
      onChange()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div data-testid="my-loan">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <div style={{ minWidth: 0 }}>
          <Anchor component={Link} to={`/my/catalog/${loan.mediaItemId}`} fw={600}>
            {loan.title}
          </Anchor>
          <Text size="sm" c={loan.overdue ? 'red.7' : undefined} fw={loan.overdue ? 600 : undefined}>
            Due {showDate(loan.dueDate)}
            {loan.overdue && ` – ${loan.daysOverdue} day${loan.daysOverdue === 1 ? '' : 's'} overdue`}
          </Text>
          <Text size="xs" c="dimmed">
            {loan.copy} · lent {showDate(loan.loanDate)}
            {loan.maxRenewals > 0 && ` · renewed ${loan.renewalCount} of ${loan.maxRenewals} times`}
          </Text>
        </div>
        {loan.canRenew && (
          <Button size="xs" variant="light" leftSection={<IconRefresh size={14} />} onClick={() => void renew()} loading={busy}>
            Renew
          </Button>
        )}
      </Group>
      {!loan.canRenew && loan.renewRefusal && (
        <Text size="xs" c="dimmed" mt={4} data-testid="renew-refusal">
          Cannot be renewed: {loan.renewRefusal} {loan.renewHint}
        </Text>
      )}
      <ErrorAlert error={error} />
    </div>
  )
}

/** The place in the queue (FR-36) or the hold (FR-38); cancelling (FR-40). */
function ReservationRow({ reservation: r, onChange }: { reservation: MyReservation; onChange: () => void }) {
  const cancel = () =>
    modals.openConfirmModal({
      title: `Cancel the reservation of “${r.title}”?`,
      children: (
        <Text size="sm">
          {r.status === 'READY'
            ? 'The copy held for you goes to the next patron or back on the shelf.'
            : 'You leave the queue; the patrons after you move up.'}
        </Text>
      ),
      labels: { confirm: 'Cancel reservation', cancel: 'Keep it' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await api(`/api/patron/reservations/${r.id}/cancel`, { method: 'POST', body: {} })
          notifications.show({ color: 'teal', title: 'Reservation cancelled', message: `“${r.title}”` })
        } catch (e) {
          notifications.show({ color: 'red', title: 'Not cancelled', message: e instanceof Error ? e.message : '' })
        }
        onChange()
      },
    })
  return (
    <Group justify="space-between" wrap="nowrap" gap="sm" data-testid="my-reservation">
      <div style={{ minWidth: 0 }}>
        <Anchor component={Link} to={`/my/catalog/${r.mediaItemId}`} fw={600}>
          {r.title}
        </Anchor>
        {r.status === 'READY' ? (
          <Group gap={6}>
            <Badge color="violet" variant="light" size="sm">
              Ready
            </Badge>
            <Text size="sm">
              Held for you{r.holdExpiryDate ? ` until ${showDate(r.holdExpiryDate)}` : ''} – collect it at the library.
            </Text>
          </Group>
        ) : (
          <Text size="sm">
            Number {r.position} in the queue
            <Text span size="xs" c="dimmed">
              {' '}
              · reserved {showDate(r.requestDate)}
            </Text>
          </Text>
        )}
      </div>
      <Button size="xs" variant="subtle" color="red" onClick={cancel}>
        Cancel
      </Button>
    </Group>
  )
}
