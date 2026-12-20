import { useMemo } from 'react'
import { Anchor, Button, Card, Center, CloseButton, Group, Loader, SegmentedControl, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconBooks, IconSearch } from '@tabler/icons-react'
import { Link, useSearchParams } from 'react-router'
import { fold } from '../../catalog/search'
import { useToday } from '../../hooks/useToday'
import { isActive, isOverdue } from '../../loans/loanRules'
import { useAllLoanRows, type LoanRow } from '../../loans/useLoans'
import { LoanList } from './LoanList'

type Filter = 'ACTIVE' | 'OVERDUE' | 'HISTORY' | 'ALL'

/**
 * The Loans view (NFR-3): active loans with their due dates, overdue loans and the loan history; Return (UC-8) and
 * Renew (UC-10) on every active loan. New loans start from the copy of an item (UC-7).
 */
export function LoansPage() {
  const rows = useAllLoanRows()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const filter = (params.get('filter') as Filter | null) ?? 'ACTIVE'
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const shown = useMemo(() => {
    const q = fold(query.trim())
    const matches = (r: LoanRow) => !q || fold(r.title).includes(q) || fold(r.patronName).includes(q)
    return (rows ?? []).filter((r) => {
      const active = isActive(r.loan)
      const ok =
        filter === 'ALL' ||
        (filter === 'ACTIVE' && active) ||
        (filter === 'OVERDUE' && isOverdue(r.loan, today)) ||
        (filter === 'HISTORY' && !active)
      return ok && matches(r)
    })
  }, [rows, filter, query, today])
  const active = (rows ?? []).filter((r) => isActive(r.loan)).length
  const overdue = (rows ?? []).filter((r) => isOverdue(r.loan, today)).length

  return (
    <Stack gap="md">
      <div>
        <Title order={2} visibleFrom="sm">
          Loans
        </Title>
        {rows && (
          <Text c="dimmed" size="sm" data-testid="loan-count">
            {active} active · {overdue} overdue
          </Text>
        )}
      </div>

      {!rows ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : rows.length === 0 ? (
        <Card withBorder padding="xl" data-testid="no-loans">
          <Stack align="center" gap="xs">
            <Text fw={600}>No loans yet</Text>
            <Text size="sm" c="dimmed" ta="center">
              To lend a copy, open the item in the catalog and choose “Lend” next to an available copy.
            </Text>
            <Button component={Link} to="/catalog" mt="xs" leftSection={<IconBooks size={18} />}>
              Go to the catalog
            </Button>
          </Stack>
        </Card>
      ) : (
        <>
          <Group gap="xs" wrap="wrap">
            <TextInput
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Search title or patron…"
              leftSection={<IconSearch size={18} />}
              value={query}
              onChange={(e) => set('q', e.currentTarget.value)}
              rightSection={query ? <CloseButton aria-label="Clear search" onClick={() => set('q', null)} /> : null}
              aria-label="Search loans"
            />
            <SegmentedControl
              value={filter}
              onChange={(v) => set('filter', v === 'ACTIVE' ? null : v)}
              data={[
                { value: 'ACTIVE', label: 'Active' },
                { value: 'OVERDUE', label: 'Overdue' },
                { value: 'HISTORY', label: 'History' },
                { value: 'ALL', label: 'All' },
              ]}
              aria-label="Loans to show"
            />
          </Group>
          <LoanList
            rows={shown}
            empty={
              <Text c="dimmed" size="sm" data-testid="no-match">
                {filter === 'OVERDUE' && !query ? 'No loan is overdue.' : 'No loan matches.'}{' '}
                {filter !== 'ALL' && (
                  <Anchor component="button" size="sm" onClick={() => set('filter', 'ALL')}>
                    Show all loans
                  </Anchor>
                )}
              </Text>
            }
          />
        </>
      )}
    </Stack>
  )
}
