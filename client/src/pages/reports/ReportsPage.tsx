import { Center, Loader, Stack, Tabs, Title } from '@mantine/core'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useLibraryData } from '../../reports/useLibraryData'
import { InventoryReport } from './InventoryReport'
import { FinesReport, MostBorrowedReport, OverdueReport, PatronHistoryReport, StatisticsReport } from './Reports'

const REPORTS = [
  { value: 'inventory', label: 'Inventory' },
  { value: 'overdue', label: 'Overdue loans' },
  { value: 'fines', label: 'Outstanding fines' },
  { value: 'most-borrowed', label: 'Most borrowed' },
  { value: 'patron', label: 'Patron history' },
  { value: 'statistics', label: 'Reading statistics' },
] as const

/**
 * The Reports view (NFR-3; ReportView of UC-17): the inventory (UC-13) and the five reports of FR-64. Each report has its
 * own address (/reports/overdue …), so that it can be bookmarked; ?patron= opens the history of a patron.
 */
export function ReportsPage() {
  const { report = 'inventory' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const data = useLibraryData()
  const current = REPORTS.some((r) => r.value === report) ? report : 'inventory'

  return (
    <Stack gap="md">
      <Title order={2} visibleFrom="sm" data-no-print>
        Reports
      </Title>
      <Tabs
        value={current}
        onChange={(v) => v && navigate(`/reports/${v}`, { replace: true })}
        variant="pills"
        data-no-print
      >
        <Tabs.List style={{ flexWrap: 'wrap' }}>
          {REPORTS.map((r) => (
            <Tabs.Tab key={r.value} value={r.value}>
              {r.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>
      {!data ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : current === 'inventory' ? (
        <InventoryReport data={data} />
      ) : current === 'overdue' ? (
        <OverdueReport data={data} />
      ) : current === 'fines' ? (
        <FinesReport data={data} />
      ) : current === 'most-borrowed' ? (
        <MostBorrowedReport data={data} />
      ) : current === 'patron' ? (
        <PatronHistoryReport data={data} initialPatron={params.get('patron')} />
      ) : (
        <StatisticsReport data={data} />
      )}
    </Stack>
  )
}
