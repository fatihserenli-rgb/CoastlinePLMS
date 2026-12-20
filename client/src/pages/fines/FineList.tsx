import { useState, type ReactNode } from 'react'
import { Anchor, Badge, Button, Card, Group, Stack, Text } from '@mantine/core'
import { IconCash, IconReceiptOff } from '@tabler/icons-react'
import { Link } from 'react-router'
import { FINE_STATUS_COLOR, FINE_STATUS_LABEL } from '../../fines/types'
import { fineLabel, type FineRow } from '../../fines/useFines'
import { formatAmount } from '../../lib/format'
import { showDate } from '../../loans/loanRules'
import { usePendingIds } from '../../sync/useSync'
import { PaymentDialog, WaiveDialog } from './FineDialogs'

interface Props {
  rows: FineRow[]
  /** leave out the patron on their own page */
  hide?: 'patron'
  empty?: ReactNode
}

/** Fines as compact rows with the outstanding amount, payments and waiver (UC-12). */
export function FineList({ rows, hide, empty }: Props) {
  const pending = usePendingIds()
  const [paying, setPaying] = useState<FineRow | null>(null)
  const [waiving, setWaiving] = useState<FineRow | null>(null)

  if (rows.length === 0) return <>{empty}</>
  return (
    <Stack gap="xs">
      {rows.map((row) => {
        const f = row.fine
        const open = f.status === 'UNPAID' || f.status === 'PARTIALLY_PAID'
        return (
          <Card key={f.id} withBorder padding="sm" data-testid="fine-row">
            <Group justify="space-between" wrap="wrap" gap="xs" align="center">
              <Stack gap={2} style={{ flex: '1 1 220px', minWidth: 0 }}>
                <Text fw={600} truncate>
                  {row.mediaItemId ? (
                    <Anchor component={Link} to={`/catalog/${row.mediaItemId}`} inherit c="inherit">
                      {fineLabel(row)}
                    </Anchor>
                  ) : (
                    fineLabel(row)
                  )}
                </Text>
                {hide !== 'patron' && (
                  <Text size="sm">
                    <Anchor component={Link} to={`/patrons/${f.patronId}`} inherit>
                      {row.patronName}
                    </Anchor>
                  </Text>
                )}
                <Text size="xs" c="dimmed">
                  Issued {showDate(f.issueDate)} · fine {formatAmount(f.amount)}
                  {f.payments.length > 0 &&
                    ` · paid ${f.payments.map((p) => `${formatAmount(p.amount)} on ${showDate(p.date)}`).join(', ')}`}
                </Text>
                {f.waiverReason && (
                  <Text size="xs" c="dimmed" data-testid="waiver-note">
                    Waived{f.closedDate ? ` on ${showDate(f.closedDate)}` : ''}: {f.waiverReason}
                  </Text>
                )}
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {pending.has(f.id) && (
                  <Badge variant="light" color="orange" size="sm">
                    Not synchronised
                  </Badge>
                )}
                <Stack gap={0} align="flex-end">
                  {open && (
                    <Text fw={700} size="sm" c="red.8" data-testid="fine-outstanding">
                      {formatAmount(f.outstandingAmount)}
                    </Text>
                  )}
                  <Badge variant="light" color={FINE_STATUS_COLOR[f.status]} size="sm" data-testid="fine-status">
                    {FINE_STATUS_LABEL[f.status]}
                  </Badge>
                </Stack>
                {open && (
                  <>
                    <Button size="xs" variant="light" leftSection={<IconCash size={14} />} onClick={() => setPaying(row)}>
                      Pay
                    </Button>
                    <Button
                      size="xs"
                      variant="subtle"
                      color="gray"
                      leftSection={<IconReceiptOff size={14} />}
                      onClick={() => setWaiving(row)}
                    >
                      Waive
                    </Button>
                  </>
                )}
              </Group>
            </Group>
          </Card>
        )
      })}
      <PaymentDialog row={paying} onClose={() => setPaying(null)} />
      <WaiveDialog row={waiving} onClose={() => setWaiving(null)} />
    </Stack>
  )
}
