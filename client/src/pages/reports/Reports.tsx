import { useState } from 'react'
import { Anchor, Badge, Group, Progress, SimpleGrid, Stack, Table, Text } from '@mantine/core'
import { Link } from 'react-router'
import { PatronSelect } from '../../components/PatronSelect'
import { FINE_STATUS_COLOR, FINE_STATUS_LABEL } from '../../fines/types'
import { useToday } from '../../hooks/useToday'
import { formatAmount } from '../../lib/format'
import { daysLate, isActive, showDate } from '../../loans/loanRules'
import { PROGRESS_STATUS_COLOR, PROGRESS_STATUS_LABEL } from '../../progress/types'
import { mostBorrowed, outstandingFines, overdueLoans, patronHistory, readingStatistics } from '../../reports/reports'
import { fineText, loanLabel, patronName, type LibraryData } from '../../reports/useLibraryData'
import { RESERVATION_STATUS_LABEL } from '../../reservations/types'
import { KIND_LABEL } from '../../catalog/types'
import { EmptyReport, Figure, ReportCard } from './ReportParts'
import { usePeriod } from './usePeriod'

const PatronLink = ({ data, id }: { data: LibraryData; id: string }) => (
  <Anchor component={Link} to={`/patrons/${id}`} size="sm">
    {patronName(data, id)}
  </Anchor>
)

/** FR-64: the overdue loans today, with the fine they would have if returned today. */
export function OverdueReport({ data }: { data: LibraryData }) {
  const today = useToday()
  const rows = overdueLoans(data.loans, today)
  const total = rows.reduce((s, r) => s + Math.round(r.fineSoFar * 100), 0) / 100
  return (
    <ReportCard
      title="Overdue loans"
      description={`Loans not returned after their due date, on ${showDate(today)}. The fine is what the patron would owe if the copy came back today.`}
      testId="report-overdue"
    >
      {rows.length === 0 ? (
        <EmptyReport>No loan is overdue.</EmptyReport>
      ) : (
        <>
          <Text size="sm" mb="xs" data-testid="report-summary">
            {rows.length} overdue loan{rows.length === 1 ? '' : 's'} · fines so far {formatAmount(total)}
          </Text>
          <Table.ScrollContainer minWidth={560}>
            <Table verticalSpacing="xs" striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Copy</Table.Th>
                  <Table.Th>Patron</Table.Th>
                  <Table.Th>Due</Table.Th>
                  <Table.Th>Days late</Table.Th>
                  <Table.Th ta="right">Fine so far</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((r) => (
                  <Table.Tr key={r.loan.id} data-testid="report-row">
                    <Table.Td>{loanLabel(data, r.loan)}</Table.Td>
                    <Table.Td>
                      <PatronLink data={data} id={r.loan.patronId} />
                    </Table.Td>
                    <Table.Td>{showDate(r.loan.dueDate)}</Table.Td>
                    <Table.Td>
                      <Text size="sm" c="red.7" fw={600}>
                        {r.daysLate}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">{formatAmount(r.fineSoFar)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </>
      )}
    </ReportCard>
  )
}

/** FR-64: what the patrons still owe, by patron; the period limits the issue date. */
export function FinesReport({ data }: { data: LibraryData }) {
  const { period, label, picker } = usePeriod('ALL')
  const groups = outstandingFines(data.fines, period)
  const total = groups.reduce((s, g) => s + Math.round(g.total * 100), 0) / 100
  return (
    <ReportCard
      title="Outstanding fines"
      description="Unpaid and partly paid fines by patron, the largest amount first."
      controls={picker}
      testId="report-fines"
    >
      {groups.length === 0 ? (
        <EmptyReport>No fine is outstanding ({label}).</EmptyReport>
      ) : (
        <Stack gap="md">
          <Text size="sm" data-testid="report-summary">
            {groups.length} patron{groups.length === 1 ? '' : 's'} owe {formatAmount(total)} ({label})
          </Text>
          {groups.map((g) => (
            <div key={g.patronId} data-testid="report-row">
              <Group justify="space-between" mb={4}>
                <PatronLink data={data} id={g.patronId} />
                <Text size="sm" fw={700} c="red.8">
                  {formatAmount(g.total)}
                </Text>
              </Group>
              <Table verticalSpacing={4} fz="sm">
                <Table.Tbody>
                  {g.fines.map((f) => (
                    <Table.Tr key={f.id}>
                      <Table.Td>{fineText(data, f)}</Table.Td>
                      <Table.Td c="dimmed">issued {showDate(f.issueDate)}</Table.Td>
                      <Table.Td>
                        <Badge size="xs" variant="light" color={FINE_STATUS_COLOR[f.status]}>
                          {FINE_STATUS_LABEL[f.status]}
                        </Badge>
                      </Table.Td>
                      <Table.Td ta="right">{formatAmount(f.outstandingAmount)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </div>
          ))}
        </Stack>
      )}
    </ReportCard>
  )
}

/** FR-64: the items lent most often in the period. */
export function MostBorrowedReport({ data }: { data: LibraryData }) {
  const { period, label, picker } = usePeriod('THIS_YEAR')
  const rows = mostBorrowed(data.loans, period, 1000)
    .map((r) => ({ ...r, item: data.item.get(r.mediaItemId) }))
    .sort((a, b) => b.loans - a.loans || (a.item?.title ?? '').localeCompare(b.item?.title ?? ''))
    .slice(0, 20)
  const max = rows[0]?.loans ?? 1
  return (
    <ReportCard
      title="Most borrowed items"
      description="How often each item was lent in the period (by loan date), the 20 most borrowed."
      controls={picker}
      testId="report-most-borrowed"
    >
      {rows.length === 0 ? (
        <EmptyReport>No loans in this period ({label}).</EmptyReport>
      ) : (
        <Stack gap="xs">
          {rows.map((r, i) => (
            <div key={r.mediaItemId} data-testid="report-row">
              <Group justify="space-between" gap="xs" wrap="nowrap">
                <Text size="sm" truncate>
                  {i + 1}.{' '}
                  {r.item ? (
                    <Anchor component={Link} to={`/catalog/${r.mediaItemId}`} inherit>
                      {r.item.title}
                    </Anchor>
                  ) : (
                    '(removed item)'
                  )}
                  {r.item && (
                    <Text span size="xs" c="dimmed">
                      {' '}
                      · {KIND_LABEL[r.item.kind]}
                    </Text>
                  )}
                </Text>
                <Text size="sm" fw={600}>
                  {r.loans} loan{r.loans === 1 ? '' : 's'}
                </Text>
              </Group>
              <Progress value={(r.loans / max) * 100} size="sm" mt={4} />
            </div>
          ))}
        </Stack>
      )}
    </ReportCard>
  )
}

/** FR-64: the loans, fines and reservations of one patron in the period. */
export function PatronHistoryReport({ data, initialPatron }: { data: LibraryData; initialPatron?: string | null }) {
  const [patronId, setPatronId] = useState<string | null>(initialPatron ?? null)
  const { period, label, picker } = usePeriod('ALL')
  const h = patronId ? patronHistory(patronId, data.loans, data.fines, data.reservations, period) : null
  return (
    <ReportCard
      title="Borrowing history of a patron"
      description="Every loan of the patron with its return, and the fines and reservations, in the period."
      controls={
        <>
          <PatronSelect patrons={data.patrons} value={patronId} onChange={setPatronId} />
          {picker}
        </>
      }
      testId="report-patron"
    >
      {!h ? (
        <EmptyReport>Choose a patron.</EmptyReport>
      ) : h.loans.length + h.fines.length + h.reservations.length === 0 ? (
        <EmptyReport>
          {patronName(data, patronId!)} has no loans, fines or reservations ({label}).
        </EmptyReport>
      ) : (
        <Stack gap="md">
          <SimpleGrid cols={{ base: 2, sm: 5 }} spacing="xs">
            <Figure label="Loans" value={h.summary.loans} testId="ph-loans" />
            <Figure label="Still on loan" value={h.summary.active} testId="ph-active" />
            <Figure label="Returned late" value={h.summary.returnedLate} testId="ph-late" />
            <Figure label="Fines issued" value={formatAmount(h.summary.fined)} testId="ph-fined" />
            <Figure label="Still owed" value={formatAmount(h.summary.owed)} testId="ph-owed" alert={h.summary.owed > 0} />
          </SimpleGrid>
          {h.loans.length > 0 && (
            <Table.ScrollContainer minWidth={520}>
              <Table verticalSpacing="xs" striped>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Copy</Table.Th>
                    <Table.Th>Lent</Table.Th>
                    <Table.Th>Due</Table.Th>
                    <Table.Th>Returned</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {h.loans.map((l) => {
                    const late = l.returnDate ? daysLate(l, l.returnDate) : 0
                    return (
                      <Table.Tr key={l.id} data-testid="report-row">
                        <Table.Td>{loanLabel(data, l)}</Table.Td>
                        <Table.Td>{showDate(l.loanDate)}</Table.Td>
                        <Table.Td>{showDate(l.dueDate)}</Table.Td>
                        <Table.Td>
                          {isActive(l) ? (
                            <Badge size="xs" variant="light" color="teal">
                              on loan
                            </Badge>
                          ) : l.lost ? (
                            `lost ${showDate(l.returnDate!)}`
                          ) : (
                            <>
                              {showDate(l.returnDate!)}
                              {late > 0 && (
                                <Text span size="xs" c="red.7">
                                  {' '}
                                  ({late} day{late === 1 ? '' : 's'} late)
                                </Text>
                              )}
                            </>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    )
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          {h.fines.length > 0 && (
            <div>
              <Text fw={600} size="sm" mb={4}>
                Fines
              </Text>
              {h.fines.map((f) => (
                <Text key={f.id} size="sm">
                  {showDate(f.issueDate)} · {fineText(data, f)} · {formatAmount(f.amount)} ·{' '}
                  {FINE_STATUS_LABEL[f.status].toLowerCase()}
                </Text>
              ))}
            </div>
          )}
          {h.reservations.length > 0 && (
            <div>
              <Text fw={600} size="sm" mb={4}>
                Reservations
              </Text>
              {h.reservations.map((r) => (
                <Text key={r.id} size="sm">
                  {showDate(r.requestDate)} · {data.item.get(r.mediaItemId)?.title ?? '(removed item)'} ·{' '}
                  {RESERVATION_STATUS_LABEL[r.status].toLowerCase()}
                </Text>
              ))}
            </div>
          )}
        </Stack>
      )}
    </ReportCard>
  )
}

/** "3 h 5 min" */
const hours = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`

/** "November 2026" */
const monthName = (month: string) =>
  new Date(`${month}-01T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

/**
 * FR-64: reading and viewing statistics from the sessions of the progress tracking (UC-15) – pages read and minutes
 * watched in the period, per month and per item, the items completed and the reading pace.
 */
export function StatisticsReport({ data }: { data: LibraryData }) {
  const { period, label, picker } = usePeriod('THIS_YEAR')
  const st = readingStatistics(data.progress, data.item, period)
  return (
    <ReportCard
      title="Reading and viewing statistics"
      description="Pages read and minutes watched in the period (by session date), the items completed and the reading pace."
      controls={picker}
      testId="report-statistics"
    >
      {st.sessions === 0 && st.booksCompleted + st.dvdsCompleted === 0 ? (
        <EmptyReport>
          No reading or viewing sessions in this period ({label}). Use “Log session” on the page of a book or DVD.
        </EmptyReport>
      ) : (
        <Stack gap="md">
          <SimpleGrid cols={{ base: 2, sm: 3, md: 6 }} spacing="xs">
            <Figure label="Pages read" value={st.pagesRead} testId="st-pages" />
            <Figure label="Minutes watched" value={st.minutesWatched} testId="st-minutes" />
            <Figure label="Sessions" value={st.sessions} testId="st-sessions" />
            <Figure label="Books finished" value={st.booksCompleted} testId="st-books" to="/catalog?kind=BOOK&progress=COMPLETED" />
            <Figure label="DVDs finished" value={st.dvdsCompleted} testId="st-dvds" to="/catalog?kind=DVD&progress=COMPLETED" />
            <Figure
              label="Pages per hour"
              value={st.pagesPerHour ?? '–'}
              testId="st-pace"
            />
          </SimpleGrid>
          {st.readingMinutes > 0 && (
            <Text size="sm" c="dimmed" data-testid="st-reading-time">
              Reading time entered: {hours(st.readingMinutes)}
            </Text>
          )}
          {st.months.length > 0 && (
            <Table.ScrollContainer minWidth={360}>
              <Table verticalSpacing="xs" striped data-testid="st-months">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Month</Table.Th>
                    <Table.Th ta="right">Pages read</Table.Th>
                    <Table.Th ta="right">Minutes watched</Table.Th>
                    <Table.Th ta="right">Sessions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {st.months.map((m) => (
                    <Table.Tr key={m.month}>
                      <Table.Td>{monthName(m.month)}</Table.Td>
                      <Table.Td ta="right">{m.pages}</Table.Td>
                      <Table.Td ta="right">{m.minutes}</Table.Td>
                      <Table.Td ta="right">{m.sessions}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          {st.items.length > 0 && (
            <Table.ScrollContainer minWidth={480}>
              <Table verticalSpacing="xs" striped>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Item</Table.Th>
                    <Table.Th ta="right">Sessions</Table.Th>
                    <Table.Th ta="right">Read / watched</Table.Th>
                    <Table.Th>Status</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {st.items.map((r) => {
                    const it = data.item.get(r.mediaItemId)!
                    const p = data.progress.find((x) => x.id === r.mediaItemId)
                    return (
                      <Table.Tr key={r.mediaItemId} data-testid="report-row">
                        <Table.Td>
                          <Anchor component={Link} to={`/catalog/${r.mediaItemId}`} size="sm">
                            {it.title}
                          </Anchor>
                          <Text span size="xs" c="dimmed">
                            {' '}
                            · {KIND_LABEL[it.kind]}
                          </Text>
                        </Table.Td>
                        <Table.Td ta="right">{r.sessions}</Table.Td>
                        <Table.Td ta="right">
                          {r.amount} {it.kind === 'BOOK' ? 'pages' : 'min'}
                          {r.readingMinutes > 0 && (
                            <Text span size="xs" c="dimmed">
                              {' '}
                              in {hours(r.readingMinutes)}
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td>
                          {p && (
                            <Badge size="xs" variant="light" color={PROGRESS_STATUS_COLOR[p.status]}>
                              {PROGRESS_STATUS_LABEL[p.status]}
                            </Badge>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    )
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
        </Stack>
      )}
    </ReportCard>
  )
}
