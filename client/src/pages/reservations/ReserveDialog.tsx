import { useState } from 'react'
import { Alert, Button, Group, Loader, Modal, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useLiveQuery } from 'dexie-react-hooks'
import type { MediaItem } from '../../catalog/types'
import { PatronSelect } from '../../components/PatronSelect'
import { useToday } from '../../hooks/useToday'
import { finesAboveThreshold, blockedBecause, isBlocked } from '../../loans/loanRules'
import { activeLoansOf, standingFor } from '../../loans/useLoans'
import { usePatrons } from '../../patrons/usePatrons'
import { positionIn, reserveRefusal } from '../../reservations/reservationRules'
import { openReservationOf, queueOfItem } from '../../reservations/useReservations'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

interface Props {
  item: MediaItem
  opened: boolean
  onClose: () => void
  /** the patron chosen already (e.g. from the refusal of a loan, UC-7 3b) */
  patronId?: string | null
}

/**
 * Boundary object of UC-11 Reserve Media Item: the librarian chooses the patron; the system checks FR-37 and adds the
 * patron to the end of the queue, showing the position (FR-36).
 */
export function ReserveDialog({ item, opened, onClose, patronId }: Props) {
  return (
    <Modal opened={opened} onClose={onClose} title={`Reserve “${item.title}”`} size="lg" closeOnClickOutside={false}>
      {opened && <ReserveForm item={item} initialPatronId={patronId ?? null} onDone={onClose} />}
    </Modal>
  )
}

function ReserveForm({ item, initialPatronId, onDone }: { item: MediaItem; initialPatronId: string | null; onDone: () => void }) {
  const engine = useSyncEngine()
  const patrons = usePatrons()
  const today = useToday()
  const [patronId, setPatronId] = useState<string | null>(initialPatronId)
  const [busy, setBusy] = useState(false)
  const queue = useLiveQuery(() => queueOfItem(item.id), [item.id])
  const copyAvailable = useLiveQuery(
    async () => (await db.copies.where('mediaItemId').equals(item.id).toArray()).some((c) => c.status === 'AVAILABLE'),
    [item.id],
  )
  const patron = patrons?.find((p) => p.id === patronId)
  const checked = useLiveQuery(async () => {
    if (!patron) return null
    const [loans, open, standing] = await Promise.all([
      activeLoansOf(patron.id),
      openReservationOf(patron.id, item.id),
      standingFor(patron, today),
    ])
    return {
      patronId: patron.id,
      standing,
      refusal: reserveRefusal({
        patronName: patron.name,
        patronStatus: patron.status,
        title: item.title,
        copyAvailable: !!copyAvailable,
        patronHasLoan: loans.some((l) => l.mediaItemId === item.id),
        openReservation: open?.status === 'WAITING' || open?.status === 'READY' ? open.status : null,
        queuePosition: open ? positionIn(await queueOfItem(item.id), open.id) : 0,
      }),
    }
  }, [patron, item.id, item.title, copyAvailable, today])

  if (!patrons || !queue || copyAvailable === undefined) return <Loader />
  const result = checked && checked.patronId === patronId ? checked : null

  const reserve = async () => {
    if (!patron || !result || result.refusal) return
    setBusy(true)
    await engine.enqueue('ReserveMediaItem', {
      id: crypto.randomUUID(),
      mediaItemId: item.id,
      patronId: patron.id,
      requestDate: today,
    })
    // FR-36: the position in the queue
    notifications.show({
      color: 'teal',
      title: 'Reserved',
      message: `${patron.name} is number ${queue.length + 1} in the queue for “${item.title}”.`,
    })
    onDone()
  }

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed" data-testid="queue-length">
        {queue.length === 0
          ? 'Nobody is waiting for this item yet.'
          : `${queue.length} patron${queue.length === 1 ? ' is' : 's are'} waiting for this item.`}
      </Text>
      {copyAvailable && (
        <Alert color="orange" variant="light">
          A copy is available: lend it instead of reserving (UC-11 2a).
        </Alert>
      )}
      {patrons.length === 0 ? (
        <Alert color="orange" variant="light">
          There are no patrons yet. Add the patron under “Patrons” first.
        </Alert>
      ) : (
        <PatronSelect patrons={patrons} value={patronId} onChange={setPatronId} autoFocus={!initialPatronId} />
      )}
      {result && !result.refusal && (
        <Alert color="blue" variant="light" data-testid="reserve-position">
          {patron?.name} will be number <b>{queue.length + 1}</b> in the queue. When a copy comes back, it is held for
          the first patron in the queue.
          {isBlocked(result.standing) && (
            <Text size="sm" mt={4} c="red.8">
              {result.standing.name} is blocked ({blockedBecause(result.standing)}).{' '}
              {finesAboveThreshold(result.standing) ? 'The fines' : 'The block'} must be cleared before the held copy can
              be lent.
            </Text>
          )}
        </Alert>
      )}
      {result?.refusal && (
        <Alert color="red" variant="light" data-testid="reserve-refusal">
          <Text size="sm" fw={600}>
            {result.refusal.message}
          </Text>
          <Text size="sm">{result.refusal.hint}</Text>
        </Alert>
      )}
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => void reserve()} disabled={!result || !!result.refusal} loading={busy}>
          Reserve
        </Button>
      </Group>
    </Stack>
  )
}
