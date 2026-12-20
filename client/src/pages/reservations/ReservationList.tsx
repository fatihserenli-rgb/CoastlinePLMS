import { useState, type ReactNode } from 'react'
import { Anchor, Badge, Button, Card, Group, Stack, Text } from '@mantine/core'
import { IconTransfer, IconX } from '@tabler/icons-react'
import { Link } from 'react-router'
import type { Copy, MediaItem } from '../../catalog/types'
import { useToday } from '../../hooks/useToday'
import { showDate } from '../../loans/loanRules'
import { holdExpired, isOpen } from '../../reservations/reservationRules'
import { RESERVATION_STATUS_COLOR, RESERVATION_STATUS_LABEL } from '../../reservations/types'
import type { ReservationRow } from '../../reservations/useReservations'
import { db } from '../../sync/db'
import { usePendingIds } from '../../sync/useSync'
import { LendDialog } from '../loans/LendDialog'
import { useCancelReservation } from './useCancelReservation'

interface Props {
  rows: ReservationRow[]
  /** leave out what the page already shows */
  hide?: 'item' | 'patron'
  empty?: ReactNode
}

/** Reservations as compact rows: the queue position, the held copy, Cancel (FR-40) and Lend for a Ready one. */
export function ReservationList({ rows, hide, empty }: Props) {
  const today = useToday()
  const pending = usePendingIds()
  const cancel = useCancelReservation()
  const [lending, setLending] = useState<{ item: MediaItem; copy: Copy; number: number } | null>(null)

  const lend = async (row: ReservationRow) => {
    const r = row.reservation
    const [item, copy] = await Promise.all([db.items.get(r.mediaItemId), r.copyId ? db.copies.get(r.copyId) : undefined])
    if (item && copy) setLending({ item, copy, number: row.copyNumber ?? 0 })
  }

  if (rows.length === 0) return <>{empty}</>
  return (
    <Stack gap="xs">
      {rows.map((row) => {
        const r = row.reservation
        return (
          <Card key={r.id} withBorder padding="sm" data-testid="reservation-row">
            <Group justify="space-between" wrap="wrap" gap="xs" align="center">
              <Stack gap={2} style={{ flex: '1 1 220px', minWidth: 0 }}>
                {hide !== 'item' && (
                  <Text fw={600} truncate>
                    <Anchor component={Link} to={`/catalog/${r.mediaItemId}`} inherit c="inherit">
                      {row.title}
                    </Anchor>
                  </Text>
                )}
                {hide !== 'patron' && (
                  <Text size="sm" fw={hide === 'item' ? 600 : undefined}>
                    <Anchor component={Link} to={`/patrons/${r.patronId}`} inherit>
                      {row.patronName}
                    </Anchor>
                  </Text>
                )}
                <Text size="xs" c="dimmed">
                  Reserved {showDate(r.requestDate)}
                  {r.status === 'READY' && r.holdExpiryDate && ` · copy #${row.copyNumber ?? '?'} held until ${showDate(r.holdExpiryDate)}`}
                  {r.closedDate && ` · ${RESERVATION_STATUS_LABEL[r.status].toLowerCase()} ${showDate(r.closedDate)}`}
                </Text>
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {pending.has(r.id) && (
                  <Badge variant="light" color="orange" size="sm">
                    Not synchronised
                  </Badge>
                )}
                <Status row={row} today={today} />
                {r.status === 'READY' && (
                  <Button size="xs" variant="light" leftSection={<IconTransfer size={14} />} onClick={() => void lend(row)}>
                    Lend
                  </Button>
                )}
                {isOpen(r) && (
                  <Button
                    size="xs"
                    variant="subtle"
                    color="red"
                    leftSection={<IconX size={14} />}
                    onClick={() => cancel(row)}
                    aria-label={`Cancel the reservation of ${row.patronName}`}
                  >
                    Cancel
                  </Button>
                )}
              </Group>
            </Group>
          </Card>
        )
      })}
      {lending && (
        <LendDialog
          item={lending.item}
          copy={lending.copy}
          copyNumber={lending.number}
          opened
          onClose={() => setLending(null)}
        />
      )}
    </Stack>
  )
}

function Status({ row, today }: { row: ReservationRow; today: string }) {
  const r = row.reservation
  if (r.status === 'WAITING') {
    return (
      <Badge variant="light" color="blue" size="sm" data-testid="reservation-status">
        Number {row.position || '?'} in the queue
      </Badge>
    )
  }
  if (r.status === 'READY' && holdExpired(r, today)) {
    // FR-39: ended by the next check of the library (the next synchronisation)
    return (
      <Badge variant="light" color="orange" size="sm" data-testid="reservation-status">
        Hold expired
      </Badge>
    )
  }
  return (
    <Badge variant="light" color={RESERVATION_STATUS_COLOR[r.status]} size="sm" data-testid="reservation-status">
      {r.status === 'READY' ? 'Ready for pickup' : RESERVATION_STATUS_LABEL[r.status]}
    </Badge>
  )
}
