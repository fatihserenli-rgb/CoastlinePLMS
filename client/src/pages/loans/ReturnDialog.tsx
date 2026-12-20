import { useState } from 'react'
import { Alert, Button, Checkbox, Group, Loader, Modal, NumberInput, Select, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconCash, IconClockHour4 } from '@tabler/icons-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CONDITIONS, type Condition } from '../../catalog/types'
import { daysCharged, lateFine, replacementRefusal } from '../../fines/fineRules'
import { useToday } from '../../hooks/useToday'
import { formatAmount } from '../../lib/format'
import { daysLate, showDate } from '../../loans/loanRules'
import { copyLabel, type LoanRow } from '../../loans/useLoans'
import { nextHold } from '../../reservations/useReservations'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

/**
 * Boundary object of UC-8 Return Copy (ReturnCopyForm, Figure 3.10): closes the loan with today's date (FR-30);
 * optionally notes the condition of the copy (step 2, FR-34) or that the copy was lost with a replacement fine
 * (1a, FR-45). Shows the late fine (UC-9) and whether the copy will be held for a waiting patron (FR-31, FR-38).
 */
export function ReturnDialog({ row, onClose }: { row: LoanRow | null; onClose: () => void }) {
  return (
    <Modal opened={row !== null} onClose={onClose} title="Return copy" size="md" closeOnClickOutside={false}>
      {row && <ReturnForm row={row} onDone={onClose} />}
    </Modal>
  )
}

function ReturnForm({ row, onDone }: { row: LoanRow; onDone: () => void }) {
  const engine = useSyncEngine()
  const today = useToday()
  const copy = useLiveQuery(() => db.copies.get(row.loan.copyId), [row.loan.copyId])
  const { loan } = row
  // a loan cannot end before it began (only possible after moving the developer clock back)
  const returnDate = today < loan.loanDate ? loan.loanDate : today
  const hold = useLiveQuery(async () => {
    const h = await nextHold(loan.mediaItemId, returnDate)
    if (!h) return null
    const r = await db.reservations.get(h.reservationId)
    return { ...h, patronName: (r && (await db.patrons.get(r.patronId))?.name) ?? 'a patron' }
  }, [loan.mediaItemId, returnDate])
  const [condition, setCondition] = useState<Condition | null>(null)
  const [lost, setLost] = useState(false)
  const [replacement, setReplacement] = useState<number | string>('')
  const [busy, setBusy] = useState(false)
  if ((copy === undefined && row.copyNumber !== null) || hold === undefined) return <Loader />

  const late = daysLate(loan, today)
  const fine = lateFine(loan.terms, loan.dueDate, returnDate)
  const charged = daysCharged(loan.terms, loan.dueDate, returnDate)
  const current = copy?.condition ?? null
  const chosen = condition ?? current
  const replacementAmount = typeof replacement === 'number' ? replacement : 0
  const replacementError = lost ? replacementRefusal(replacementAmount) : null

  const record = async () => {
    if (replacementError) return
    setBusy(true)
    const fineAmount = lost ? replacementAmount : fine
    await engine.enqueue('ReturnCopy', {
      id: loan.id,
      copyId: loan.copyId,
      returnDate,
      lost,
      condition: !lost && chosen && chosen !== current ? chosen : null,
      fine:
        fineAmount > 0
          ? { id: crypto.randomUUID(), patronId: loan.patronId, kind: lost ? 'REPLACEMENT' : 'LATE_RETURN', amount: fineAmount }
          : null,
      holdFor: lost || !hold ? null : { reservationId: hold.reservationId, holdExpiryDate: hold.holdExpiryDate },
    })
    // UC-8 step 6: the result
    const parts = lost
      ? [`The loss of ${copyLabel(row)} is recorded and the loan is closed.`]
      : [`${copyLabel(row)} is back from ${row.patronName}.`]
    if (fineAmount > 0)
      parts.push(`${lost ? 'Replacement' : 'Late'} fine of ${formatAmount(fineAmount)} for ${row.patronName}.`)
    if (!lost) parts.push(hold ? `Held for ${hold.patronName} until ${showDate(hold.holdExpiryDate)}.` : 'Available again.')
    notifications.show({
      color: lost ? 'orange' : 'teal',
      title: lost ? 'Loss recorded' : 'Copy returned',
      message: parts.join(' '),
    })
    onDone()
  }

  return (
    <Stack gap="md">
      <div>
        <Text fw={600}>{copyLabel(row)}</Text>
        <Text size="sm" c="dimmed">
          Borrowed by {row.patronName} on {showDate(loan.loanDate)}, due {showDate(loan.dueDate)}
        </Text>
      </div>
      {!lost && late > 0 && (
        <Alert color={fine > 0 ? 'red' : 'orange'} variant="light" icon={<IconCash size={18} />} data-testid="return-late">
          The copy comes back {late} day{late === 1 ? '' : 's'} late.{' '}
          {fine > 0 ? (
            <span data-testid="return-fine">
              A late fine of <b>{formatAmount(fine)}</b> will be recorded ({charged} day{charged === 1 ? '' : 's'} ×{' '}
              {formatAmount(loan.terms.dailyFineRate)}
              {loan.terms.gracePeriodDays > 0
                ? ` after ${loan.terms.gracePeriodDays} day${loan.terms.gracePeriodDays === 1 ? '' : 's'} of grace`
                : ''}
              {fine >= loan.terms.maxFinePerLoan && charged * loan.terms.dailyFineRate > fine ? ', the maximum per loan' : ''}).
            </span>
          ) : loan.terms.dailyFineRate > 0 ? (
            'Within the grace period: no fine.'
          ) : (
            'The policy of the loan has no late fines.'
          )}
        </Alert>
      )}
      {!lost && hold && (
        <Alert color="violet" variant="light" icon={<IconClockHour4 size={18} />} data-testid="return-hold">
          {hold.patronName} is waiting for this item: the copy will be held for them until{' '}
          {showDate(hold.holdExpiryDate)}.
        </Alert>
      )}
      <Checkbox
        label="The patron lost the copy"
        description="Closes the loan and records the copy as lost."
        checked={lost}
        onChange={(e) => setLost(e.currentTarget.checked)}
      />
      {lost && (
        <NumberInput
          label="Replacement fine"
          description="The amount the patron pays for the lost copy (FR-45). Leave empty for no fine."
          value={replacement}
          onChange={setReplacement}
          min={0}
          decimalScale={2}
          decimalSeparator=","
          suffix=" TL"
          error={replacementError?.message}
          data-testid="replacement-fine"
        />
      )}
      {!lost && copy && (
        <Select
          label="Condition of the copy"
          description="Change it if the copy comes back damaged; it is recorded in the history of the copy."
          data={CONDITIONS}
          value={chosen}
          onChange={(v) => setCondition(v as Condition | null)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />
      )}
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button color={lost ? 'orange' : undefined} onClick={() => void record()} loading={busy} disabled={!!replacementError}>
          {lost ? 'Record loss' : 'Record return'}
        </Button>
      </Group>
    </Stack>
  )
}
