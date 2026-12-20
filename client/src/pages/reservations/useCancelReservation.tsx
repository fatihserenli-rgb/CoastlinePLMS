import { Text } from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import { useToday } from '../../hooks/useToday'
import { showDate } from '../../loans/loanRules'
import type { ReservationRow } from '../../reservations/useReservations'
import { nextHold } from '../../reservations/useReservations'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

/**
 * UC-11 3a, FR-40: cancels a reservation after confirmation. The following patrons move up; a copy held for a Ready
 * reservation goes to the next patron in the queue or becomes Available.
 */
export function useCancelReservation() {
  const engine = useSyncEngine()
  const today = useToday()
  return (row: ReservationRow) => {
    const r = row.reservation
    const ready = r.status === 'READY'
    modals.openConfirmModal({
      title: `Cancel the reservation of ${row.patronName}?`,
      children: (
        <Text size="sm">
          {ready
            ? `Copy #${row.copyNumber ?? '?'} of “${row.title}” is no longer held for ${row.patronName}. It goes to the next patron in the queue, or becomes available.`
            : `${row.patronName} leaves the queue for “${row.title}”; the patrons after them move up.`}
        </Text>
      ),
      labels: { confirm: 'Cancel reservation', cancel: 'Keep it' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        const hold = ready ? await nextHold(r.mediaItemId, today, r.id) : null
        await engine.enqueue('CancelReservation', {
          id: r.id,
          date: today,
          copyId: ready ? r.copyId : null,
          holdFor: hold,
        })
        let next = ''
        if (hold) {
          const waiting = await db.reservations.get(hold.reservationId)
          const name = waiting && (await db.patrons.get(waiting.patronId))?.name
          next = ` The copy is now held for ${name ?? 'the next patron'} until ${showDate(hold.holdExpiryDate)}.`
        } else if (ready) next = ' The copy is available again.'
        notifications.show({ color: 'gray', title: 'Reservation cancelled', message: `${row.patronName} – “${row.title}”.${next}` })
      },
    })
  }
}
