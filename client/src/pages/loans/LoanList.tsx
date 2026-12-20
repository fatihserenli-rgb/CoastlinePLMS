import { useState, type ReactNode } from 'react'
import { Anchor, Badge, Button, Card, Group, Stack, Text } from '@mantine/core'
import { IconArrowBackUp, IconRefresh } from '@tabler/icons-react'
import { Link } from 'react-router'
import { useToday } from '../../hooks/useToday'
import { daysBetween, dueText, isActive, isOverdue, showDate } from '../../loans/loanRules'
import type { LoanRow } from '../../loans/useLoans'
import { usePendingIds } from '../../sync/useSync'
import { ReturnDialog } from './ReturnDialog'
import { useRenew } from './useRenew'

interface Props {
  rows: LoanRow[]
  /** leave out what the page already shows (the item on its page, the patron on theirs) */
  hide?: 'item' | 'patron'
  /** Return and Renew buttons for active loans */
  actions?: boolean
  empty?: ReactNode
}

/** Loans as compact rows, usable on phones and wide screens (Loans view, patron page, item page). */
export function LoanList({ rows, hide, actions = true, empty }: Props) {
  const today = useToday()
  const pending = usePendingIds()
  const renew = useRenew()
  const [returning, setReturning] = useState<LoanRow | null>(null)

  if (rows.length === 0) return <>{empty}</>
  return (
    <Stack gap="xs">
      {rows.map((r) => {
        const { loan } = r
        const active = isActive(loan)
        return (
          <Card key={loan.id} withBorder padding="sm" data-testid="loan-row">
            <Group justify="space-between" wrap="wrap" gap="xs" align="center">
              <Stack gap={2} style={{ flex: '1 1 220px', minWidth: 0 }}>
                {hide !== 'item' && (
                  <Text fw={600} truncate>
                    <Anchor component={Link} to={`/catalog/${loan.mediaItemId}`} inherit c="inherit">
                      {r.title}
                    </Anchor>
                    {r.copyNumber && (
                      <Text span c="dimmed" fw={400} size="sm">
                        {' '}
                        · copy #{r.copyNumber}
                      </Text>
                    )}
                  </Text>
                )}
                {hide !== 'patron' && (
                  <Text size="sm" fw={hide === 'item' ? 600 : undefined}>
                    {hide === 'item' && r.copyNumber ? `Copy #${r.copyNumber} · ` : ''}
                    <Anchor component={Link} to={`/patrons/${loan.patronId}`} inherit>
                      {r.patronName}
                    </Anchor>
                  </Text>
                )}
                <Text size="xs" c="dimmed">
                  Lent {showDate(loan.loanDate)} · due {showDate(loan.dueDate)}
                  {loan.returnDate && ` · ${loan.lost ? 'lost' : 'returned'} ${showDate(loan.returnDate)}`}
                  {loan.renewalCount > 0 && ` · renewed ${loan.renewalCount} of ${loan.terms.maxRenewals}`}
                </Text>
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {pending.has(loan.id) && (
                  <Badge variant="light" color="orange" size="sm">
                    Not synchronised
                  </Badge>
                )}
                <StatusBadge row={r} today={today} />
                {actions && active && (
                  <>
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<IconArrowBackUp size={14} />}
                      onClick={() => setReturning(r)}
                    >
                      Return
                    </Button>
                    <Button
                      size="xs"
                      variant="subtle"
                      leftSection={<IconRefresh size={14} />}
                      onClick={() => void renew(r)}
                    >
                      Renew
                    </Button>
                  </>
                )}
              </Group>
            </Group>
          </Card>
        )
      })}
      <ReturnDialog row={returning} onClose={() => setReturning(null)} />
    </Stack>
  )
}

function StatusBadge({ row, today }: { row: LoanRow; today: string }) {
  const { loan } = row
  if (!isActive(loan)) {
    return (
      <Badge variant="light" color={loan.lost ? 'gray' : 'blue'} size="sm" data-testid="loan-status">
        {loan.lost ? 'Lost' : 'Returned'}
      </Badge>
    )
  }
  const overdue = isOverdue(loan, today)
  const soon = !overdue && daysBetween(today, loan.dueDate) <= 1
  return (
    <Badge variant="light" color={overdue ? 'red' : soon ? 'orange' : 'teal'} size="sm" data-testid="loan-status">
      {dueText(loan, today)}
    </Badge>
  )
}
