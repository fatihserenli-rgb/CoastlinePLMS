import { useState } from 'react'
import { Alert, Button, Group, List, Loader, Modal, SimpleGrid, Stack, Text, ThemeIcon } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconCheck, IconClockHour4, IconX } from '@tabler/icons-react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Copy, MediaItem } from '../../catalog/types'
import { PatronSelect } from '../../components/PatronSelect'
import { useToday } from '../../hooks/useToday'
import { formatAmount } from '../../lib/format'
import { blockedBecause, copyRefusal, dueDate, isBlocked, lendRefusal, showDate } from '../../loans/loanRules'
import { standingFor } from '../../loans/useLoans'
import { usePatrons } from '../../patrons/usePatrons'
import { holdOfCopy, openReservationOf } from '../../reservations/useReservations'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

interface Props {
  item: MediaItem
  copy: Copy
  copyNumber: number
  opened: boolean
  onClose: () => void
  /** UC-7 3b: the copy is held for another patron – reserve the item for this patron instead */
  onReserve?: (patronId: string) => void
}

/**
 * Boundary object of UC-7 Lend Copy (Figure 3.18): patron selection, loan and due date computed from the library
 * policy, and the result of the eligibility checks (FR-27, FR-28, FR-44). From the copy row: Lend → choose the patron
 * → Lend copy, i.e. at most five interactions after the item has been found (NFR-1). A held copy is offered to the
 * patron it is held for (FR-38).
 */
export function LendDialog({ item, copy, copyNumber, opened, onClose, onReserve }: Props) {
  return (
    // not closed by a click outside: a click on the patron list must never end the lending half-way
    <Modal opened={opened} onClose={onClose} title={`Lend “${item.title}”`} size="lg" closeOnClickOutside={false}>
      {opened && <LendForm item={item} copy={copy} copyNumber={copyNumber} onDone={onClose} onReserve={onReserve} />}
    </Modal>
  )
}

function LendForm({
  item,
  copy,
  copyNumber,
  onDone,
  onReserve,
}: {
  item: MediaItem
  copy: Copy
  copyNumber: number
  onDone: () => void
  onReserve?: (patronId: string) => void
}) {
  const engine = useSyncEngine()
  const patrons = usePatrons()
  const today = useToday()
  const policy = useLiveQuery(() => db.policy.toCollection().first(), [])
  // FR-38: the reservation for which the copy is held (its patron is chosen at once)
  const hold = useLiveQuery(async () => (copy.status === 'HELD' ? ((await holdOfCopy(copy.id)) ?? null) : null), [
    copy.id,
    copy.status,
  ])
  const [chosen, setPatronId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const patronId = chosen ?? hold?.patronId ?? null
  const patron = patrons?.find((p) => p.id === patronId)
  // the result belongs to one patron: a quick change of the patron never shows the checks of the previous one
  const checked = useLiveQuery(
    async () => (patron ? { patronId: patron.id, standing: await standingFor(patron, today) } : null),
    [patron, today],
  )
  const standing = checked && checked.patronId === patronId ? checked.standing : null

  if (!patrons || policy === undefined || hold === undefined) return <Loader />
  if (!policy) {
    return (
      <Alert color="orange" variant="light">
        The library policy is not on this device yet. Connect to the internet once, so that the loan period is known.
      </Alert>
    )
  }

  const heldForPatron = !!hold && hold.patronId === patronId
  const heldFor = hold ? patrons.find((p) => p.id === hold.patronId) : undefined
  const refusal = standing ? lendRefusal(standing, policy.borrowingLimit, copy.status, heldForPatron) : null
  const due = dueDate(today, policy.loanPeriodDays)

  const lend = async () => {
    if (!patron || !standing || refusal) return
    setBusy(true)
    const reservation = await openReservationOf(patron.id, item.id)
    await engine.enqueue('LendCopy', {
      id: crypto.randomUUID(),
      copyId: copy.id,
      patronId: patron.id,
      mediaItemId: item.id,
      loanDate: today,
      dueDate: due,
      terms: {
        loanPeriodDays: policy.loanPeriodDays,
        maxRenewals: policy.maxRenewals,
        dailyFineRate: policy.dailyFineRate,
        gracePeriodDays: policy.gracePeriodDays,
        maxFinePerLoan: policy.maxFinePerLoan,
      },
      reservationId: reservation?.id ?? null,
    })
    notifications.show({
      color: 'teal',
      title: 'Copy lent',
      message:
        `${item.title} (copy ${copyNumber}) is lent to ${patron.name} until ${showDate(due)}.` +
        (reservation ? ' The reservation is fulfilled.' : ''),
    })
    onDone()
  }

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        Copy #{copyNumber}
        {copy.shelfLocation ? ` · shelf ${copy.shelfLocation}` : ''}
      </Text>
      {hold && (
        <Alert color="violet" variant="light" icon={<IconClockHour4 size={18} />} data-testid="lend-held">
          This copy is held for {heldFor?.name ?? 'a patron'}
          {hold.holdExpiryDate ? ` until ${showDate(hold.holdExpiryDate)}` : ''} (reservation).
        </Alert>
      )}
      {patrons.length === 0 ? (
        <Alert color="orange" variant="light">
          There are no patrons yet. Add the patron under “Patrons” first.
        </Alert>
      ) : (
        <PatronSelect patrons={patrons} value={patronId} onChange={setPatronId} autoFocus={!hold} />
      )}

      <SimpleGrid cols={2} spacing="xs">
        <Stack gap={0}>
          <Text size="xs" c="dimmed">
            Loan date
          </Text>
          <Text fw={600} data-testid="loan-date">
            {showDate(today)}
          </Text>
        </Stack>
        <Stack gap={0}>
          <Text size="xs" c="dimmed">
            Due date (loan period {policy.loanPeriodDays} days)
          </Text>
          <Text fw={600} data-testid="due-date">
            {showDate(due)}
          </Text>
        </Stack>
      </SimpleGrid>

      {standing && (
        <List spacing={4} size="sm" center data-testid="lend-checks">
          <Check
            ok={standing.status === 'ACTIVE' && !isBlocked(standing)}
            text={
              standing.status === 'DEACTIVATED'
                ? `${standing.name} is deactivated`
                : isBlocked(standing)
                  ? `${standing.name} is blocked (${blockedBecause(standing)})`
                  : `${standing.name} is active and not blocked` +
                    (standing.unpaidFines > 0 ? ` (unpaid fines ${formatAmount(standing.unpaidFines)})` : '')
            }
          />
          <Check
            ok={standing.activeLoans < policy.borrowingLimit}
            text={`${standing.activeLoans} of ${policy.borrowingLimit} allowed loans`}
          />
          <Check
            ok={copyRefusal(copy.status, heldForPatron) === null}
            text={
              copy.status === 'HELD'
                ? heldForPatron
                  ? `Copy #${copyNumber} is held for ${standing.name}`
                  : `Copy #${copyNumber} is held for another patron`
                : `Copy #${copyNumber} is available`
            }
          />
        </List>
      )}

      {refusal && (
        <Alert color="red" variant="light" data-testid="lend-refusal">
          <Text size="sm" fw={600}>
            {refusal.message}
          </Text>
          <Text size="sm">{refusal.hint}</Text>
          {copy.status === 'HELD' && !heldForPatron && onReserve && patron && refusal.code === 'COPY_NOT_AVAILABLE' && (
            <Button
              size="xs"
              variant="light"
              mt="xs"
              leftSection={<IconClockHour4 size={14} />}
              onClick={() => {
                onDone()
                onReserve(patron.id)
              }}
            >
              Reserve for {patron.name}
            </Button>
          )}
        </Alert>
      )}

      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => void lend()} disabled={!standing || !!refusal} loading={busy}>
          Lend copy
        </Button>
      </Group>
    </Stack>
  )
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return (
    <List.Item
      icon={
        <ThemeIcon color={ok ? 'teal' : 'red'} size={20} radius="xl">
          {ok ? <IconCheck size={14} /> : <IconX size={14} />}
        </ThemeIcon>
      }
    >
      {text}
    </List.Item>
  )
}
