import { Text } from '@mantine/core'
import { modals } from '@mantine/modals'
import { notifications } from '@mantine/notifications'
import { showRefusal } from '../../components/refusal'
import { useToday } from '../../hooks/useToday'
import { renew, showDate } from '../../loans/loanRules'
import { copyLabel, standingFor, type LoanRow } from '../../loans/useLoans'
import { queueOfItem } from '../../reservations/useReservations'
import { db } from '../../sync/db'
import { useSyncEngine } from '../../sync/useSync'

/**
 * UC-10 Renew Loan: checks the renewals, the reservation queue and the patron (FR-32, FR-33, FR-44), shows the new due date and renews after
 * confirmation – or shows why the loan cannot be renewed.
 */
export function useRenew() {
  const engine = useSyncEngine()
  const today = useToday()
  return async (row: LoanRow) => {
    const patron = (await db.patrons.get(row.loan.patronId)) ?? {
      id: row.loan.patronId,
      name: row.patronName,
      status: 'ACTIVE' as const,
    }
    const standing = await standingFor(patron, today)
    // FR-33: another patron is waiting for the item
    const waiting = (await queueOfItem(row.loan.mediaItemId)).length > 0
    const result = renew(row.loan, standing, waiting)
    if (result.refusal) return showRefusal(result.refusal)
    const n = row.loan.renewalCount + 1
    modals.openConfirmModal({
      title: `Renew the loan of ${copyLabel(row)}?`,
      children: (
        <Text size="sm" data-testid="renew-preview">
          {row.patronName} can keep the copy until <b>{showDate(result.dueDate)}</b> instead of{' '}
          {showDate(row.loan.dueDate)}. This is renewal {n} of {row.loan.terms.maxRenewals}.
        </Text>
      ),
      labels: { confirm: 'Renew', cancel: 'Cancel' },
      onConfirm: async () => {
        await engine.enqueue('RenewLoan', { id: row.loan.id, dueDate: result.dueDate })
        notifications.show({
          color: 'teal',
          title: 'Loan renewed',
          message: `${copyLabel(row)} is now due on ${showDate(result.dueDate)}.`,
        })
      },
    })
  }
}
