import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../sync/db'
import { copy, fine, goTo, item, loan, patron, put, reservation, setPolicy } from '../../test/library'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

// UC-13 Monitor Inventory (FR-48) and UC-17 View Reports (FR-64) on the device; the dashboard of Figure 3.16

const dune = { ...item('dune', 'Dune'), lowStockThreshold: 1 }
const hobbit = { ...item('hobbit', 'The Hobbit'), lowStockThreshold: 2 }
const solaris = { ...item('solaris', 'Solaris'), kind: 'DVD' as const, director: 'Andrei Tarkovsky', authors: [] }
const mehmet = patron('mehmet', 'Mehmet Kaya')
const elif = patron('elif', 'Elif Şahin')

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  await setPolicy()
  await put({
    items: [dune, hobbit, solaris],
    copies: [
      copy('d1', 'dune', 1, 'ON_LOAN'),
      copy('d2', 'dune', 2, 'ON_LOAN'),
      { ...copy('h1', 'hobbit', 1, 'LOST'), condition: 'DAMAGED' },
      copy('h2', 'hobbit', 2),
      copy('s1', 'solaris', 1),
    ],
    patrons: [mehmet, elif],
    loans: [
      loan('l1', 'd1', 'dune', 'mehmet', '2026-11-01'), // due 15.11.
      loan('l2', 'd2', 'dune', 'elif', '2026-11-05'), // due 19.11.
      loan('l3', 's1', 'solaris', 'elif', '2026-09-01', { returnDate: '2026-09-20' }),
      loan('l4', 'd1', 'dune', 'elif', '2026-01-10', { returnDate: '2026-01-20' }),
    ],
    fines: [fine('f1', 'elif', 'l3', 8, { issueDate: '2026-09-20' })],
    reservations: [reservation('r1', 'dune', 'mehmet', '2026-11-08')],
  })
  await goTo('2026-11-19')
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})

describe('inventory (UC-13, FR-48)', () => {
  it('shows the numbers and the items in low stock; the threshold can be changed (step 4)', async () => {
    renderApp('/reports')
    const report = await screen.findByTestId('report-inventory')
    expect(await within(report).findByTestId('inv-items')).toHaveTextContent('3Media items (2 books, 1 DVDs)')
    expect(within(report).getByTestId('inv-copies')).toHaveTextContent('5')
    expect(within(report).getByTestId('inv-on-loan')).toHaveTextContent('2')
    expect(within(report).getByTestId('inv-overdue')).toHaveTextContent('1') // Mehmet's loan, due 15.11.
    expect(within(report).getByTestId('inv-lost')).toHaveTextContent('1')
    expect(within(report).getByTestId('inv-damaged')).toHaveTextContent('1')
    const rows = within(report).getAllByTestId('low-stock-row')
    // Dune: 0 of 2 (threshold 1); The Hobbit: 1 of 2 (threshold 2)
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Dune'),
      expect.stringContaining('The Hobbit'),
    ])
    expect(rows[1]).toHaveTextContent('1 of 2')

    await userEvent.click(within(rows[1]).getByRole('button', { name: 'Change threshold' }))
    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByLabelText('Threshold')
    await userEvent.clear(input)
    await userEvent.type(input, '1')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(within(report).getAllByTestId('low-stock-row')).toHaveLength(1))
    expect((await db.outbox.toArray())[0].payload).toEqual({
      id: 'hobbit',
      changes: { lowStockThreshold: 1 },
      before: { lowStockThreshold: 2 },
    })
  })
})

describe('inventory links (fix after manual testing)', () => {
  it('opens the view behind each number, with its filter', async () => {
    const { router } = renderApp('/reports/inventory')
    const report = await screen.findByTestId('report-inventory')
    // lost copies: the catalog shows the items with a lost copy
    await userEvent.click(await within(report).findByTestId('inv-lost'))
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/catalog?availability=lost'))
    const items = await screen.findAllByTestId('catalog-item')
    expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining('The Hobbit')])

    const cases: [string, string][] = [
      ['inv-items', '/catalog'],
      ['inv-copies', '/catalog'],
      ['inv-available', '/catalog?availability=available'],
      ['inv-on-loan', '/loans'],
      ['inv-overdue', '/loans?filter=OVERDUE'],
      ['inv-held', '/reservations?filter=READY'],
      ['inv-damaged', '/catalog?condition=DAMAGED'],
    ]
    for (const [testId, to] of cases) {
      await router.navigate('/reports/inventory')
      await userEvent.click(await screen.findByTestId(testId))
      await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe(to))
    }
  }, 15_000) // eight pages are opened one after the other; under the load of the whole suite it can take over 5 s
})

describe('reports (UC-17, FR-64)', () => {
  it('overdue loans with the fine so far', async () => {
    renderApp('/reports/overdue')
    const report = await screen.findByTestId('report-overdue')
    expect(await within(report).findByTestId('report-summary')).toHaveTextContent('1 overdue loan · fines so far 6,00 TL')
    expect(within(report).getByTestId('report-row')).toHaveTextContent('Dune (copy 1)Mehmet Kaya15.11.202646,00 TL')
  })

  it('outstanding fines by patron', async () => {
    renderApp('/reports/fines')
    const report = await screen.findByTestId('report-fines')
    expect(await within(report).findByTestId('report-summary')).toHaveTextContent('1 patron owe 8,00 TL (all time)')
    expect(within(report).getByTestId('report-row')).toHaveTextContent('Late return of Solaris (copy 1)')
    // UC-17 step 2 and 3a: a period without fines
    await userEvent.click(within(report).getByText('Last 30 days'))
    expect(await within(report).findByTestId('empty-report')).toHaveTextContent('No fine is outstanding')
  })

  it('most borrowed items in a period', async () => {
    renderApp('/reports/most-borrowed')
    const report = await screen.findByTestId('report-most-borrowed')
    // this year: Dune 3 loans, Solaris 1
    const rows = await within(report).findAllByTestId('report-row')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^1\. Dune.*3 loans$/),
      expect.stringMatching(/^2\. Solaris · DVD1 loan$/),
    ])
    await userEvent.click(within(report).getByText('Last 30 days'))
    await waitFor(() => expect(within(report).getAllByTestId('report-row')).toHaveLength(1))
    expect(within(report).getByTestId('report-row')).toHaveTextContent('2 loans')
  })

  it('the borrowing history of a patron, opened from the patron page', async () => {
    const { router } = renderApp('/patrons/elif')
    await userEvent.click(await screen.findByRole('link', { name: 'History report' }))
    expect(router.state.location.pathname).toBe('/reports/patron')
    const report = await screen.findByTestId('report-patron')
    expect(await within(report).findByTestId('ph-loans')).toHaveTextContent('3')
    expect(within(report).getByTestId('ph-active')).toHaveTextContent('1')
    expect(within(report).getByTestId('ph-late')).toHaveTextContent('1') // Solaris, 5 days late
    expect(within(report).getByTestId('ph-owed')).toHaveTextContent('8,00 TL')
    expect(within(report).getAllByTestId('report-row')[1]).toHaveTextContent('Solaris (copy 1)01.09.202615.09.202620.09.2026 (5 days late)')
  })

  it('reading statistics without sessions are empty (UC-17 3a)', async () => {
    renderApp('/reports/statistics')
    expect(await screen.findByTestId('empty-report')).toHaveTextContent('No reading or viewing sessions in this period')
  })
})

describe('dashboard (Figure 3.16)', () => {
  it('shows the numbers, the loans due next and leads to the views', async () => {
    const { router } = renderApp('/')
    await waitFor(() => expect(screen.getByTestId('count-books')).toHaveTextContent('2Books'))
    expect(screen.getByTestId('count-dvds')).toHaveTextContent('1DVDs')
    await waitFor(() => expect(screen.getByTestId('count-on-loan')).toHaveTextContent('2On loan'))
    expect(screen.getByTestId('count-overdue')).toHaveTextContent('1Overdue')
    expect(screen.getByTestId('count-reservations')).toHaveTextContent('1Reservations')
    expect(screen.getByTestId('count-fines')).toHaveTextContent('1Open fines')
    const due = await screen.findAllByTestId('due-soon-row')
    expect(due.map((r) => r.textContent)).toEqual([
      'Dune (copy 1)Mehmet Kaya15.11.20264 days overdue',
      'Dune (copy 2)Elif Şahin19.11.2026due today',
    ])
    // the search of the header opens the catalog
    await userEvent.type(screen.getByLabelText('Search the catalog'), 'hobbit{enter}')
    await waitFor(() => expect(router.state.location.search).toBe('?q=hobbit'))
  })

  it('Lend: finds the item and opens the lending dialog for its available copy', async () => {
    renderApp('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Lend' }))
    const dialog = await screen.findByRole('dialog', { name: 'Lend a copy' })
    await userEvent.click(await within(dialog).findByLabelText('Item'))
    // Dune has no copy to lend
    expect(screen.queryByRole('option', { name: /^Dune/ })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('option', { name: /^The Hobbit .* 1 available$/ }))
    const lend = await screen.findByRole('dialog', { name: 'Lend “The Hobbit”' })
    expect(within(lend).getByText(/Copy #2/)).toBeInTheDocument()
  })

  it('Return: finds the loan by patron and opens the return dialog', async () => {
    renderApp('/')
    await userEvent.click(await screen.findByRole('button', { name: 'Return' }))
    const dialog = await screen.findByRole('dialog', { name: 'Return a copy' })
    await userEvent.type(await within(dialog).findByLabelText('Loan'), 'mehmet')
    await userEvent.click(await screen.findByRole('option', { name: 'Dune (copy 1) – Mehmet Kaya (due 15.11.2026)' }))
    const ret = await screen.findByRole('dialog', { name: 'Return copy' })
    expect(await within(ret).findByTestId('return-fine')).toHaveTextContent('6,00 TL')
  })
})
