import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Copy, MediaItem } from '../../catalog/types'
import { emptyItemData } from '../../catalog/types'
import { localToday, setClockOffset } from '../../lib/clock'
import { addDays, daysBetween } from '../../loans/loanRules'
import type { Loan } from '../../loans/types'
import type { Patron } from '../../patrons/types'
import { db, type StoredPolicy } from '../../sync/db'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

// The RAD scenarios lendDune and lateReturnWithFine, on the device (UC-7, UC-8, UC-10)

const item = (id: string, title: string): MediaItem => ({
  ...emptyItemData('BOOK'),
  title,
  authors: ['Frank Herbert'],
  id,
  createdAt: '2026-10-01T09:00:00Z',
  updatedAt: '2026-10-01T09:00:00Z',
  version: 1,
})
const copy = (id: string, mediaItemId: string, n: number, status: Copy['status'] = 'AVAILABLE'): Copy => ({
  id,
  mediaItemId,
  shelfLocation: 'A3',
  condition: n === 1 ? 'GOOD' : 'WORN',
  acquisitionDate: null,
  status,
  createdAt: `2026-10-0${n}T09:00:00Z`,
  updatedAt: '',
  version: 1,
})
const patron = (id: string, name: string): Patron => ({
  id,
  name,
  email: `${id}@example.com`,
  phone: null,
  status: 'ACTIVE',
  registrationDate: '2026-10-01',
  createdAt: '2026-10-01T09:00:00Z',
  updatedAt: '',
  version: 1,
})
const TERMS = { loanPeriodDays: 14, maxRenewals: 2, dailyFineRate: 2, gracePeriodDays: 1, maxFinePerLoan: 50 }
const loan = (id: string, copyId: string, mediaItemId: string, patronId: string, loanDate: string, over: Partial<Loan> = {}): Loan => ({
  id,
  copyId,
  mediaItemId,
  patronId,
  loanDate,
  dueDate: addDays(loanDate, 14),
  returnDate: null,
  renewalCount: 0,
  lost: false,
  terms: TERMS,
  createdAt: '2026-11-01T09:00:00Z',
  updatedAt: '',
  version: 1,
  ...over,
})
const POLICY: StoredPolicy = {
  id: 'l1',
  loanPeriodDays: 14,
  maxRenewals: 2,
  borrowingLimit: 5,
  dailyFineRate: 2,
  gracePeriodDays: 1,
  maxFinePerLoan: 50,
  blockingThreshold: 5,
  holdPeriodDays: 3,
  reminderDays: 2,
  readingReminderDays: 7,
}

/** Moves the developer clock of the device so that today is {@code date}. */
async function goTo(date: string) {
  setClockOffset(0)
  const seconds = daysBetween(localToday(), date) * 86400
  await db.setMeta('clockOffset', seconds)
  setClockOffset(seconds)
}

async function put(rows: { items?: MediaItem[]; copies?: Copy[]; patrons?: Patron[]; loans?: Loan[] }) {
  await db.items.bulkPut(rows.items ?? [])
  await db.serverItems.bulkPut(rows.items ?? [])
  await db.copies.bulkPut(rows.copies ?? [])
  await db.serverCopies.bulkPut(rows.copies ?? [])
  await db.patrons.bulkPut(rows.patrons ?? [])
  await db.serverPatrons.bulkPut(rows.patrons ?? [])
  await db.loans.bulkPut(rows.loans ?? [])
  await db.serverLoans.bulkPut(rows.loans ?? [])
}

const dune = item('dune', 'Dune')
const neuromancer = item('neuro', 'Neuromancer')
const sapiens = item('sapiens', 'Sapiens')
const dune1 = copy('dune-1', 'dune', 1)
const dune2 = copy('dune-2', 'dune', 2)
const mehmet = patron('mehmet', 'Mehmet Kaya')
const elif = patron('elif', 'Elif Şahin')
// Mehmet has 2 of 5 allowed loans (scenario lendDune step 2)
const mehmetsLoans = [
  loan('l-neuro', 'neuro-1', 'neuro', 'mehmet', '2026-10-28'),
  loan('l-sapiens', 'sapiens-1', 'sapiens', 'mehmet', '2026-10-30'),
]

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  await db.policy.put(POLICY)
  await db.serverPolicy.put(POLICY)
  await put({
    items: [dune, neuromancer, sapiens],
    copies: [dune1, dune2, copy('neuro-1', 'neuro', 1, 'ON_LOAN'), copy('sapiens-1', 'sapiens', 1, 'ON_LOAN')],
    patrons: [mehmet, elif],
    loans: mehmetsLoans,
  })
  await goTo('2026-11-01')
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})

describe('UC-7 Lend Copy (scenario lendDune)', () => {
  it('lends copy 1 to Mehmet with the checks and the due date, in four interactions (NFR-1)', async () => {
    renderApp('/catalog/dune')
    await userEvent.click(await screen.findByRole('button', { name: 'Lend copy 1' })) // 1
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText('Patron')) // 2
    await userEvent.click(await screen.findByRole('option', { name: 'Mehmet Kaya' })) // 3

    const checks = await within(dialog).findByTestId('lend-checks')
    expect(checks).toHaveTextContent('Mehmet Kaya is active and not blocked')
    expect(checks).toHaveTextContent('2 of 5 allowed loans')
    expect(checks).toHaveTextContent('Copy #1 is available')
    expect(within(dialog).getByTestId('loan-date')).toHaveTextContent('01.11.2026')
    expect(within(dialog).getByTestId('due-date')).toHaveTextContent('15.11.2026')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Lend copy' })) // 4

    // FR-29: the copy is on loan, Mehmet is shown as the borrower (FR-20)
    const row = (await screen.findAllByTestId('copy-row'))[0]
    await waitFor(() => expect(row).toHaveTextContent('On loan'))
    await waitFor(() => expect(within(row).getByTestId('borrower')).toHaveTextContent('Mehmet Kaya'))
    expect(within(row).getByTestId('borrower')).toHaveTextContent('due in 14 days')
    expect(screen.getByTestId('item-loans')).toHaveTextContent('Lent 01.11.2026 · due 15.11.2026')

    const [cmd] = await db.outbox.toArray()
    expect(cmd.type).toBe('LendCopy')
    expect(cmd.payload).toMatchObject({
      copyId: 'dune-1',
      patronId: 'mehmet',
      mediaItemId: 'dune',
      loanDate: '2026-11-01',
      dueDate: '2026-11-15',
      terms: TERMS,
    })
    expect(cmd.summary).toBe('Lend “Dune” to Mehmet Kaya')
  })

  it('refuses a blocked patron and names the reason (FR-28, NFR-2)', async () => {
    await goTo('2026-11-13') // Neuromancer was due on 11.11.: Mehmet is blocked
    renderApp('/catalog/dune')
    await userEvent.click(await screen.findByRole('button', { name: 'Lend copy 1' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText('Patron'))
    await userEvent.click(await screen.findByRole('option', { name: 'Mehmet Kaya' }))
    const refusal = await within(dialog).findByTestId('lend-refusal')
    expect(refusal).toHaveTextContent('Mehmet Kaya is blocked: 1 overdue loan.')
    expect(refusal).toHaveTextContent('Record the return of the overdue loan first.')
    expect(within(dialog).getByRole('button', { name: 'Lend copy' })).toBeDisabled()

    // Elif may borrow
    await userEvent.click(within(dialog).getByLabelText('Patron'))
    await userEvent.click(await screen.findByRole('option', { name: 'Elif Şahin' }))
    await waitFor(() => expect(within(dialog).queryByTestId('lend-refusal')).not.toBeInTheDocument())
    expect(within(dialog).getByRole('button', { name: 'Lend copy' })).toBeEnabled()
  })

  it('refuses when the borrowing limit is reached', async () => {
    await db.policy.put({ ...POLICY, borrowingLimit: 2 })
    renderApp('/catalog/dune')
    await userEvent.click(await screen.findByRole('button', { name: 'Lend copy 2' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText('Patron'))
    await userEvent.click(await screen.findByRole('option', { name: 'Mehmet Kaya' }))
    expect(await within(dialog).findByTestId('lend-refusal')).toHaveTextContent(
      'Mehmet Kaya has reached the borrowing limit (2 of 2 loans).',
    )
  })
})

describe('UC-8 Return Copy and UC-10 Renew Loan', () => {
  it('records the return of a damaged copy from the Loans view', async () => {
    await goTo('2026-11-19')
    await put({ loans: [loan('l-dune', 'dune-1', 'dune', 'mehmet', '2026-11-01')], copies: [{ ...dune1, status: 'ON_LOAN' }] })
    renderApp('/loans')
    expect(await screen.findByTestId('loan-count')).toHaveTextContent('3 active · 3 overdue')
    const row = (await screen.findAllByTestId('loan-row')).find((r) => r.textContent?.includes('Dune'))!
    expect(within(row).getByTestId('loan-status')).toHaveTextContent('4 days overdue')
    await userEvent.click(within(row).getByRole('button', { name: 'Return' }))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByTestId('return-late')).toHaveTextContent('4 days late')
    // UC-9: 3 days beyond the grace period of 1 day × 2 TL
    expect(within(dialog).getByTestId('return-fine')).toHaveTextContent(
      'A late fine of 6,00 TL will be recorded (3 days × 2,00 TL after 1 day of grace)',
    )
    await userEvent.click(within(dialog).getByLabelText('Condition of the copy'))
    await userEvent.click(await screen.findByRole('option', { name: 'Damaged' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record return' }))

    await waitFor(() => expect(screen.getByTestId('loan-count')).toHaveTextContent('2 active · 2 overdue'))
    const [cmd] = await db.outbox.toArray()
    expect(cmd.payload).toMatchObject({
      id: 'l-dune',
      copyId: 'dune-1',
      returnDate: '2026-11-19',
      lost: false,
      condition: 'DAMAGED',
      fine: { kind: 'LATE_RETURN', amount: 6, patronId: 'mehmet' },
      holdFor: null,
    })
    // the fine is shown at once, also offline
    expect(await db.fines.toArray()).toMatchObject([{ amount: 6, outstandingAmount: 6, status: 'UNPAID', loanId: 'l-dune' }])
    expect(await db.copies.get('dune-1')).toMatchObject({ status: 'AVAILABLE', condition: 'DAMAGED' })
    expect(await db.loans.get('l-dune')).toMatchObject({ returnDate: '2026-11-19' })

    await userEvent.click(screen.getByRole('radio', { name: 'History' }))
    expect(await screen.findByTestId('loan-row')).toHaveTextContent('returned 19.11.2026')
  })

  it('records a lost copy (UC-8 1a)', async () => {
    renderApp('/loans')
    const row = (await screen.findAllByTestId('loan-row')).find((r) => r.textContent?.includes('Sapiens'))!
    await userEvent.click(within(row).getByRole('button', { name: 'Return' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(await within(dialog).findByLabelText('The patron lost the copy'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record loss' }))
    await waitFor(async () => expect(await db.copies.get('sapiens-1')).toMatchObject({ status: 'LOST' }))
    expect(await db.loans.get('l-sapiens')).toMatchObject({ lost: true, returnDate: '2026-11-01' })
  })

  it('renews with the new due date, and refuses after the maximum (FR-32, FR-33)', async () => {
    renderApp('/patrons/mehmet')
    const row = (await screen.findAllByTestId('loan-row')).find((r) => r.textContent?.includes('Neuromancer'))!
    await userEvent.click(within(row).getByRole('button', { name: 'Renew' }))
    expect(await screen.findByTestId('renew-preview')).toHaveTextContent(
      'Mehmet Kaya can keep the copy until 25.11.2026 instead of 11.11.2026. This is renewal 1 of 2.',
    )
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Renew' }))
    await waitFor(async () => expect(await db.loans.get('l-neuro')).toMatchObject({ dueDate: '2026-11-25', renewalCount: 1 }))

    await db.loans.update('l-neuro', { renewalCount: 2 })
    await waitFor(() => expect(within(row).getByText(/renewed 2 of 2/)).toBeInTheDocument())
    await userEvent.click(within(row).getByRole('button', { name: 'Renew' }))
    expect(await screen.findByTestId('refusal')).toHaveTextContent('The loan has reached the maximum of 2 renewals.')
  })
})

describe('patron page (FR-7, FR-35, decision 6)', () => {
  it('shows the loans, the allowance and Blocked; refuses the deactivation', async () => {
    await goTo('2026-11-13')
    renderApp('/patrons/mehmet')
    expect(await screen.findByTestId('patron-blocked')).toHaveTextContent('Blocked')
    expect(screen.getByTestId('blocked-note')).toHaveTextContent('Mehmet Kaya is blocked: 1 overdue loan.')
    expect(screen.getByTestId('loan-allowance')).toHaveTextContent('2 of 5 allowed loans')
    expect(screen.getAllByTestId('loan-row')).toHaveLength(2)

    await userEvent.click(screen.getByRole('button', { name: 'Deactivate' }))
    const refusal = await screen.findByTestId('refusal')
    expect(refusal).toHaveTextContent('Mehmet Kaya cannot be deactivated: 2 active loans.')
    expect(refusal).toHaveTextContent('Loan: Neuromancer (copy 1), due 11.11.2026')
    expect(refusal).toHaveTextContent('Loan: Sapiens (copy 1), due 13.11.2026')
  })
})

describe('developer clock (step 7)', () => {
  it('moves the date from the settings and shows it in a banner', async () => {
    await goTo(localToday()) // offset 0
    setClockOffset(0)
    await db.setMeta('clockOffset', 0)
    const realToday = localToday()
    const { calls } = mockApi({
      'GET /api/auth/me': { status: 200, body: AYSE },
      'GET /api/dev/clock': { status: 200, body: { enabled: true, offsetSeconds: 0, offsetDays: 0, today: realToday, now: '' } },
      'POST /api/dev/clock': {
        status: 200,
        body: { enabled: true, offsetSeconds: 7 * 86400, offsetDays: 7, today: addDays(realToday, 7), now: '' },
      },
    })
    renderApp('/settings')
    const card = await screen.findByTestId('dev-tools-card')
    expect(screen.queryByTestId('dev-clock-banner')).not.toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: '+7 days' }))
    await waitFor(() => expect(within(card).getByTestId('dev-clock-date')).toHaveTextContent('(+7 days)'))
    expect(calls.find((c) => c.key === 'POST /api/dev/clock')?.body).toEqual({ days: 7 })
    expect(localToday()).toBe(addDays(realToday, 7))
    expect(await screen.findByTestId('dev-clock-banner')).toHaveTextContent('Developer clock')
  })

  it('is hidden when the server has no developer tools', async () => {
    mockApi({
      'GET /api/auth/me': { status: 200, body: AYSE },
      'GET /api/dev/clock': { status: 200, body: { enabled: false, offsetSeconds: 0, offsetDays: 0, today: '', now: '' } },
    })
    renderApp('/settings')
    await screen.findByTestId('policy-card')
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.queryByTestId('dev-tools-card')).not.toBeInTheDocument()
  })
})
