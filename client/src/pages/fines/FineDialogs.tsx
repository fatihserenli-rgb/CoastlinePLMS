import { useState } from 'react'
import { Alert, Button, Group, Modal, NumberInput, Stack, Text, Textarea } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { afterPayment, paymentRefusal, waiverRefusal } from '../../fines/fineRules'
import { fineLabel, type FineRow } from '../../fines/useFines'
import { useToday } from '../../hooks/useToday'
import { formatAmount } from '../../lib/format'
import { isBlocked } from '../../loans/loanRules'
import { standingFor } from '../../loans/useLoans'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

/** Tells the librarian when a payment or a waiver ends the block of the patron (UC-12 step 4). */
async function unblockedNote(row: FineRow, today: string): Promise<string> {
  const patron = await db.patrons.get(row.fine.patronId)
  if (!patron) return ''
  return isBlocked(await standingFor(patron, today)) ? '' : ` ${patron.name} is no longer blocked.`
}

/** UC-12 step 2: records a payment for a fine (FR-42); larger than the outstanding amount is refused (2a). */
export function PaymentDialog({ row, onClose }: { row: FineRow | null; onClose: () => void }) {
  return (
    <Modal opened={row !== null} onClose={onClose} title="Record payment" size="md" closeOnClickOutside={false}>
      {row && <PaymentForm row={row} onDone={onClose} />}
    </Modal>
  )
}

function PaymentForm({ row, onDone }: { row: FineRow; onDone: () => void }) {
  const engine = useSyncEngine()
  const today = useToday()
  const { fine } = row
  const [amount, setAmount] = useState<number | string>(fine.outstandingAmount)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const value = typeof amount === 'number' ? amount : 0
  const refusal = paymentRefusal(fine, value)
  const after = refusal ? null : afterPayment(fine, value)

  const save = async () => {
    setTried(true)
    if (refusal) return
    setBusy(true)
    await engine.enqueue('RecordPayment', { id: fine.id, paymentId: crypto.randomUUID(), amount: value, date: today })
    const done = after?.status === 'PAID'
    notifications.show({
      color: 'teal',
      title: 'Payment recorded',
      message:
        `${formatAmount(value)} from ${row.patronName}. ` +
        (done ? 'The fine is paid.' : `Still outstanding: ${formatAmount(after!.outstandingAmount)}.`) +
        (await unblockedNote(row, today)),
    })
    onDone()
  }

  return (
    <Stack gap="md">
      <div>
        <Text fw={600}>{fineLabel(row)}</Text>
        <Text size="sm" c="dimmed">
          {row.patronName} · fine {formatAmount(fine.amount)} · outstanding {formatAmount(fine.outstandingAmount)}
        </Text>
      </div>
      <NumberInput
        label="Amount paid"
        value={amount}
        onChange={setAmount}
        min={0}
        decimalScale={2}
        decimalSeparator=","
        suffix=" TL"
        data-autofocus
        error={tried || refusal?.code === 'PAYMENT_TOO_LARGE' ? refusal?.message : undefined}
        data-testid="payment-amount"
      />
      {after && (
        <Text size="sm" c="dimmed" data-testid="payment-preview">
          {after.status === 'PAID'
            ? 'The fine will be paid in full.'
            : `A partial payment: ${formatAmount(after.outstandingAmount)} will remain outstanding.`}
        </Text>
      )}
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => void save()} loading={busy}>
          Record payment
        </Button>
      </Group>
    </Stack>
  )
}

/** UC-12 step 2: waives a fine with a reason (FR-43); without a reason it is not saved (2b). */
export function WaiveDialog({ row, onClose }: { row: FineRow | null; onClose: () => void }) {
  return (
    <Modal opened={row !== null} onClose={onClose} title="Waive fine" size="md" closeOnClickOutside={false}>
      {row && <WaiveForm row={row} onDone={onClose} />}
    </Modal>
  )
}

function WaiveForm({ row, onDone }: { row: FineRow; onDone: () => void }) {
  const engine = useSyncEngine()
  const today = useToday()
  const { fine } = row
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const refusal = waiverRefusal(fine, reason)

  const save = async () => {
    setTried(true)
    if (refusal) return
    setBusy(true)
    await engine.enqueue('WaiveFine', { id: fine.id, reason: reason.trim(), date: today })
    notifications.show({
      color: 'gray',
      title: 'Fine waived',
      message: `${formatAmount(fine.outstandingAmount)} of ${row.patronName} waived.` + (await unblockedNote(row, today)),
    })
    onDone()
  }

  return (
    <Stack gap="md">
      <div>
        <Text fw={600}>{fineLabel(row)}</Text>
        <Text size="sm" c="dimmed">
          {row.patronName} · outstanding {formatAmount(fine.outstandingAmount)}
        </Text>
      </div>
      <Alert color="gray" variant="light">
        The patron no longer owes the outstanding amount. The reason is kept with the fine.
      </Alert>
      <Textarea
        label="Reason"
        placeholder="e.g. first late return, waived as a courtesy"
        value={reason}
        onChange={(e) => setReason(e.currentTarget.value)}
        autosize
        minRows={2}
        maxLength={500}
        data-autofocus
        error={tried && refusal ? refusal.message : undefined}
        data-testid="waiver-reason"
      />
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button color="gray" onClick={() => void save()} loading={busy}>
          Waive fine
        </Button>
      </Group>
    </Stack>
  )
}
