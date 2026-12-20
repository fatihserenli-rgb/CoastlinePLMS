import { useState } from 'react'
import { Anchor, Button, Group, Modal, NumberInput, SimpleGrid, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Link } from 'react-router'
import { KIND_LABEL } from '../../catalog/types'
import { useToday } from '../../hooks/useToday'
import { inventory, type LowStockRow } from '../../reports/reports'
import type { LibraryData } from '../../reports/useLibraryData'
import { useSyncEngine } from '../../sync/useSync'
import { EmptyReport, Figure, ReportCard } from './ReportParts'

/**
 * Boundary object of UC-13 Monitor Inventory (FR-48): the numbers of the collection and the items whose Available copies
 * are below their low-stock threshold; the threshold can be changed here (UC-13 step 4).
 */
export function InventoryReport({ data }: { data: LibraryData }) {
  const today = useToday()
  const inv = inventory(data.items, data.copies, data.loans, today)
  const [editing, setEditing] = useState<LowStockRow | null>(null)
  return (
    <ReportCard
      title="Inventory"
      description="The state of the collection. The numbers of every item are in the catalog (available of owned copies)."
      testId="report-inventory"
    >
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
        <Figure label={`Media items (${inv.books} books, ${inv.dvds} DVDs)`} value={inv.items} testId="inv-items" to="/catalog" />
        <Figure label="Copies" value={inv.copies} testId="inv-copies" to="/catalog" />
        <Figure label="Available" value={inv.available} testId="inv-available" to="/catalog?availability=available" />
        <Figure label="On loan" value={inv.onLoan} testId="inv-on-loan" to="/loans" />
        <Figure
          label="Overdue loans"
          value={inv.overdueLoans}
          testId="inv-overdue"
          alert={inv.overdueLoans > 0}
          to="/loans?filter=OVERDUE"
        />
        <Figure label="Held for reservations" value={inv.held} testId="inv-held" to="/reservations?filter=READY" />
        <Figure label="Lost copies" value={inv.lost} testId="inv-lost" to="/catalog?availability=lost" />
        <Figure label="Damaged copies" value={inv.damaged} testId="inv-damaged" to="/catalog?condition=DAMAGED" />
      </SimpleGrid>

      <Text fw={600} mt="lg" mb="xs">
        Low stock ({inv.lowStock.length})
      </Text>
      {inv.lowStock.length === 0 ? (
        <EmptyReport>
          No item is in low stock. An item is in low stock when fewer copies are available than its low-stock threshold
          (set it with “Edit” on the item, or here once it is listed).
        </EmptyReport>
      ) : (
        <Stack gap={0} data-testid="low-stock-table">
          {inv.lowStock.map((r) => (
            <Group
              key={r.item.id}
              justify="space-between"
              wrap="wrap"
              gap="xs"
              py="xs"
              style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
              data-testid="low-stock-row"
            >
              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                <Anchor component={Link} to={`/catalog/${r.item.id}`} size="sm" fw={600}>
                  {r.item.title}
                </Anchor>
                <Text span size="xs" c="dimmed">
                  {' '}
                  · {KIND_LABEL[r.item.kind]}
                </Text>
                <Text size="sm">
                  <Text span c="red.7" fw={600}>
                    {r.available} of {r.owned}
                  </Text>{' '}
                  available · threshold {r.threshold}
                </Text>
              </div>
              <Button size="xs" variant="subtle" onClick={() => setEditing(r)} data-no-print>
                Change threshold
              </Button>
            </Group>
          ))}
        </Stack>
      )}
      <ThresholdDialog row={editing} onClose={() => setEditing(null)} />
    </ReportCard>
  )
}

/** UC-13 step 4 (UC-5): the low-stock threshold of an item (0 = off, decision 8). */
function ThresholdDialog({ row, onClose }: { row: LowStockRow | null; onClose: () => void }) {
  return (
    <Modal opened={row !== null} onClose={onClose} title="Low-stock threshold" size="sm">
      {row && <ThresholdForm row={row} onDone={onClose} />}
    </Modal>
  )
}

function ThresholdForm({ row, onDone }: { row: LowStockRow; onDone: () => void }) {
  const engine = useSyncEngine()
  const [value, setValue] = useState<number | string>(row.threshold)
  const n = typeof value === 'number' ? value : NaN
  const valid = Number.isInteger(n) && n >= 0 && n <= 1000
  const save = async () => {
    if (!valid) return
    await engine.enqueue('UpdateMediaItem', { id: row.item.id, changes: { lowStockThreshold: n } })
    notifications.show({
      color: 'teal',
      title: 'Threshold changed',
      message: n === 0 ? `No low-stock check for “${row.item.title}” any more.` : `“${row.item.title}”: low stock below ${n} available.`,
    })
    onDone()
  }
  return (
    <Stack gap="md">
      <Text size="sm">
        “{row.item.title}” has {row.available} of {row.owned} copies available.
      </Text>
      <NumberInput
        label="Threshold"
        description="Low stock when fewer copies than this are available; 0 turns the check off."
        value={value}
        onChange={setValue}
        min={0}
        max={1000}
        allowDecimal={false}
        error={!valid ? 'Enter a whole number between 0 and 1000.' : undefined}
        data-autofocus
      />
      <Group justify="flex-end">
        <Button variant="default" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={() => void save()} disabled={!valid}>
          Save
        </Button>
      </Group>
    </Stack>
  )
}
