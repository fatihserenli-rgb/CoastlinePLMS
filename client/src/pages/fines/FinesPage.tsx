import { useMemo } from 'react'
import { Anchor, Card, Center, CloseButton, Group, Loader, SegmentedControl, Stack, Text, TextInput, Title } from '@mantine/core'
import { IconSearch } from '@tabler/icons-react'
import { useSearchParams } from 'react-router'
import { fold } from '../../catalog/search'
import { unpaidTotal } from '../../fines/fineRules'
import { fineLabel, useAllFineRows, type FineRow } from '../../fines/useFines'
import { formatAmount } from '../../lib/format'
import { FineList } from './FineList'

type Filter = 'OPEN' | 'PAID' | 'WAIVED' | 'ALL'

/**
 * The Fines view (NFR-3, UC-12): open fines with the outstanding amounts, payments (FR-42) and waivers (FR-43). Fines
 * are created by late returns (UC-9, FR-41) and lost copies (FR-45).
 */
export function FinesPage() {
  const rows = useAllFineRows()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const filter = (params.get('filter') as Filter | null) ?? 'OPEN'
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const shown = useMemo(() => {
    const q = fold(query.trim())
    const matches = (r: FineRow) => !q || fold(fineLabel(r)).includes(q) || fold(r.patronName).includes(q)
    return (rows ?? []).filter((r) => {
      const s = r.fine.status
      const ok =
        filter === 'ALL' ||
        (filter === 'OPEN' && (s === 'UNPAID' || s === 'PARTIALLY_PAID')) ||
        (filter === 'PAID' && s === 'PAID') ||
        (filter === 'WAIVED' && s === 'WAIVED')
      return ok && matches(r)
    })
  }, [rows, filter, query])
  const open = (rows ?? []).filter((r) => r.fine.status === 'UNPAID' || r.fine.status === 'PARTIALLY_PAID')

  return (
    <Stack gap="md">
      <div>
        <Title order={2} visibleFrom="sm">
          Fines
        </Title>
        {rows && (
          <Text c="dimmed" size="sm" data-testid="fine-count">
            {open.length} open · {formatAmount(unpaidTotal(open.map((r) => r.fine)))} outstanding
          </Text>
        )}
      </div>

      {!rows ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : rows.length === 0 ? (
        <Card withBorder padding="xl" data-testid="no-fines">
          <Stack align="center" gap="xs">
            <Text fw={600}>No fines</Text>
            <Text size="sm" c="dimmed" ta="center">
              A fine is recorded when a copy comes back after its due date plus the grace period, or when a lent copy
              is lost. The rates are in Settings → Library policy.
            </Text>
          </Stack>
        </Card>
      ) : (
        <>
          <Group gap="xs" wrap="wrap">
            <TextInput
              style={{ flex: 1, minWidth: 220 }}
              placeholder="Search patron or title…"
              leftSection={<IconSearch size={18} />}
              value={query}
              onChange={(e) => set('q', e.currentTarget.value)}
              rightSection={query ? <CloseButton aria-label="Clear search" onClick={() => set('q', null)} /> : null}
              aria-label="Search fines"
            />
            <SegmentedControl
              value={filter}
              onChange={(v) => set('filter', v === 'OPEN' ? null : v)}
              data={[
                { value: 'OPEN', label: 'Open' },
                { value: 'PAID', label: 'Paid' },
                { value: 'WAIVED', label: 'Waived' },
                { value: 'ALL', label: 'All' },
              ]}
              aria-label="Fines to show"
            />
          </Group>
          <FineList
            rows={shown}
            empty={
              <Text c="dimmed" size="sm" data-testid="no-match">
                {filter === 'OPEN' && !query ? 'No fine is open.' : 'No fine matches.'}{' '}
                {filter !== 'ALL' && (
                  <Anchor component="button" size="sm" onClick={() => set('filter', 'ALL')}>
                    Show all fines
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
