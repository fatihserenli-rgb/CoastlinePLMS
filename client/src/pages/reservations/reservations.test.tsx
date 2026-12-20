import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../sync/db'
import { copy, fine, goTo, item, loan, patron, put, reservation, setPolicy } from '../../test/library'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

// The RAD scenarios reserveHotRead and lateReturnWithFine on the device (UC-8, UC-9, UC-11, UC-12)

const dune = item('dune', 'Dune')
const mehmet = patron('mehmet', 'Mehmet Kaya')
const elif = patron('elif', 'Elif Şahin')
const zeynep = patron('zeynep', 'Zeynep Arslan')
const ali = patron('ali', 'Ali Demir')
const mehmetsLoan = loan('l-m', 'dune-1', 'dune', 'mehmet', '2026-11-01')
const elifsLoan = loan('l-e', 'dune-2', 'dune', 'elif', '2026-11-01')

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  await setPolicy()
  // both copies of Dune are on loan (scenario reserveHotRead)
  await put({
    items: [dune],
    copies: [copy('dune-1', 'dune', 1, 'ON_LOAN'), copy('dune-2', 'dune', 2, 'ON_LOAN')],
    patrons: [mehmet, elif, zeynep, ali],
    loans: [mehmetsLoan, elifsLoan],
  })
  await goTo('2026-11-08')
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})

async function choosePatron(dialog: HTMLElement, name: string) {
  await userEvent.click(within(dialog).getByLabelText('Patron'))
  await userEvent.click(await screen.findByRole('option', { name }))
}

describe('UC-11 Reserve Media Item (scenario reserveHotRead)', () => {
  it('reserves Dune for Zeynep and shows her place in the queue (FR-36)', async () => {
    renderApp('/catalog/dune')
    await userEvent.click(await screen.findByRole('button', { name: 'Reserve' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('queue-length')).toHaveTextContent('Nobody is waiting for this item yet.')

    // UC-11 2b: Mehmet has Dune on loan
    await choosePatron(dialog, 'Mehmet Kaya')
    expect(await within(dialog).findByTestId('reserve-refusal')).toHaveTextContent('Mehmet Kaya already has “Dune” on loan.')

    await choosePatron(dialog, 'Zeynep Arslan')
    expect(await within(dialog).findByTestId('reserve-position')).toHaveTextContent('Zeynep Arslan will be number 1 in the queue')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reserve' }))

    const queue = await screen.findByTestId('item-reservations')
    expect(await within(queue).findByTestId('reservation-status')).toHaveTextContent('Number 1 in the queue')
    expect(within(queue).getByText('Zeynep Arslan')).toBeInTheDocument()
    const [cmd] = await db.outbox.toArray()
    expect(cmd).toMatchObject({ type: 'ReserveMediaItem', payload: { mediaItemId: 'dune', patronId: 'zeynep', requestDate: '2026-11-08' } })
  })

  it('does not offer a reservation while a copy is available (UC-11 2a)', async () => {
    await put({ copies: [copy('dune-3', 'dune', 3)] })
    renderApp('/catalog/dune')
    expect(await screen.findByRole('button', { name: 'Lend copy 3' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reserve' })).not.toBeInTheDocument()
  })
})

describe('UC-8 with UC-9 and a waiting reservation (scenario lateReturnWithFine)', () => {
  it('returns copy 1 four days late: 6 TL fine, held for Zeynep until 22.11., Mehmet blocked', async () => {
    await put({ reservations: [reservation('r-z', 'dune', 'zeynep', '2026-11-08')] })
    await goTo('2026-11-19')
    const { router } = renderApp('/catalog/dune')
    await userEvent.click(await screen.findByRole('button', { name: 'Return copy 1' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByTestId('return-fine')).toHaveTextContent('A late fine of 6,00 TL will be recorded')
    expect(within(dialog).getByTestId('return-hold')).toHaveTextContent(
      'Zeynep Arslan is waiting for this item: the copy will be held for them until 22.11.2026.',
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record return' }))

    await waitFor(async () => expect(await db.copies.get('dune-1')).toMatchObject({ status: 'HELD' }))
    const borrower = (await screen.findAllByTestId('borrower'))[0]
    await waitFor(() => expect(borrower).toHaveTextContent('Held for Zeynep Arslan'))
    expect(borrower).toHaveTextContent('until 22.11.2026')
    expect(await db.reservations.get('r-z')).toMatchObject({ status: 'READY', copyId: 'dune-1', holdExpiryDate: '2026-11-22' })
    expect(await db.fines.toArray()).toMatchObject([{ patronId: 'mehmet', amount: 6, status: 'UNPAID' }])

    // FR-44: 6 TL is more than the blocking threshold of 5 TL
    await router.navigate('/patrons/mehmet')
    expect(await screen.findByTestId('patron-blocked')).toBeInTheDocument()
    expect(screen.getByTestId('blocked-note')).toHaveTextContent(
      'Mehmet Kaya is blocked: unpaid fines of 6,00 TL (blocking threshold 5,00 TL).',
    )
    expect(screen.getByTestId('fine-total')).toHaveTextContent('6,00 TL unpaid')
  })

  it('records a lost copy with a replacement fine (FR-45)', async () => {
    renderApp('/loans')
    const row = (await screen.findAllByTestId('loan-row')).find((r) => r.textContent?.includes('Mehmet Kaya'))!
    await userEvent.click(within(row).getByRole('button', { name: 'Return' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(await within(dialog).findByLabelText(/The patron lost the copy/))
    await userEvent.type(within(dialog).getByLabelText(/Replacement fine/), '30')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record loss' }))
    await waitFor(async () => expect(await db.fines.toArray()).toMatchObject([{ kind: 'REPLACEMENT', amount: 30 }]))
    expect(await db.copies.get('dune-1')).toMatchObject({ status: 'LOST' })
  })
})

describe('lending a held copy (FR-28, FR-38, UC-7 3b and step 6)', () => {
  beforeEach(async () => {
    await put({
      copies: [copy('dune-1', 'dune', 1, 'HELD')],
      loans: [{ ...mehmetsLoan, returnDate: '2026-11-19' }],
      reservations: [
        reservation('r-z', 'dune', 'zeynep', '2026-11-08', { status: 'READY', copyId: 'dune-1', holdExpiryDate: '2026-11-22' }),
      ],
    })
    await goTo('2026-11-20')
  })

  it('offers the copy to Zeynep and fulfils her reservation', async () => {
    renderApp('/catalog/dune')
    await userEvent.click(await screen.findByRole('button', { name: 'Lend copy 1' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByTestId('lend-held')).toHaveTextContent('held for Zeynep Arslan until 22.11.2026')
    expect(await within(dialog).findByTestId('lend-checks')).toHaveTextContent('Copy #1 is held for Zeynep Arslan')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Lend copy' }))

    await waitFor(async () => expect(await db.reservations.get('r-z')).toMatchObject({ status: 'FULFILLED' }))
    expect(await db.copies.get('dune-1')).toMatchObject({ status: 'ON_LOAN' })
    const [cmd] = await db.outbox.toArray()
    expect(cmd.payload).toMatchObject({ copyId: 'dune-1', patronId: 'zeynep', reservationId: 'r-z' })
  })

  it('refuses another patron and offers to reserve for them instead (UC-7 3b)', async () => {
    renderApp('/catalog/dune')
    await userEvent.click(await screen.findByRole('button', { name: 'Lend copy 1' }))
    const dialog = await screen.findByRole('dialog')
    await choosePatron(dialog, 'Ali Demir')
    expect(await within(dialog).findByTestId('lend-refusal')).toHaveTextContent("The copy is held for another patron's reservation.")
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reserve for Ali Demir' }))

    const reserve = await screen.findByRole('dialog', { name: 'Reserve “Dune”' })
    expect(await within(reserve).findByTestId('reserve-position')).toHaveTextContent('Ali Demir will be number 1 in the queue')
  })
})

describe('UC-12 Manage Fines', () => {
  beforeEach(async () => {
    await put({
      loans: [
        { ...mehmetsLoan, returnDate: '2026-11-19' },
        { ...elifsLoan, returnDate: '2026-11-19' },
      ],
      fines: [fine('f1', 'mehmet', 'l-m', 6), fine('f2', 'elif', 'l-e', 8)],
    })
    await goTo('2026-11-19')
  })

  it('refuses too much, records the payment and ends the block (FR-42, FR-44, UC-12 2a)', async () => {
    renderApp('/fines')
    expect(await screen.findByTestId('fine-count')).toHaveTextContent('2 open · 14,00 TL outstanding')
    const row = (await screen.findAllByTestId('fine-row')).find((r) => r.textContent?.includes('Mehmet Kaya'))!
    expect(row).toHaveTextContent('Late return of Dune (copy 1)')
    await userEvent.click(within(row).getByRole('button', { name: 'Pay' }))

    const dialog = await screen.findByRole('dialog')
    const amount = within(dialog).getByLabelText('Amount paid')
    await userEvent.clear(amount)
    await userEvent.type(amount, '7')
    expect(await within(dialog).findByText('The payment of 7,00 TL is more than the outstanding 6,00 TL.')).toBeInTheDocument()
    await userEvent.clear(amount)
    await userEvent.type(amount, '2,5')
    expect(await within(dialog).findByTestId('payment-preview')).toHaveTextContent('3,50 TL will remain outstanding')
    await userEvent.clear(amount)
    await userEvent.type(amount, '6')
    expect(await within(dialog).findByTestId('payment-preview')).toHaveTextContent('The fine will be paid in full.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }))

    await waitFor(() => expect(screen.getByTestId('fine-count')).toHaveTextContent('1 open · 8,00 TL outstanding'))
    expect(await db.fines.get('f1')).toMatchObject({ status: 'PAID', outstandingAmount: 0 })
    expect(await screen.findByText(/Mehmet Kaya is no longer blocked\./)).toBeInTheDocument()
  })

  it('does not waive without a reason (FR-43, UC-12 2b)', async () => {
    renderApp('/patrons/elif')
    const fines = await screen.findByTestId('patron-fines')
    expect(await screen.findByTestId('patron-blocked')).toBeInTheDocument() // 8 TL > 5 TL
    await userEvent.click(await within(fines).findByRole('button', { name: 'Waive' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Waive fine' }))
    expect(await within(dialog).findByText('Enter the reason for the waiver.')).toBeInTheDocument()
    expect(await db.outbox.count()).toBe(0)

    await userEvent.type(within(dialog).getByLabelText('Reason'), 'First late return')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Waive fine' }))
    await waitFor(async () => expect(await db.fines.get('f2')).toMatchObject({ status: 'WAIVED', waiverReason: 'First late return' }))
    expect(await within(fines).findByTestId('waiver-note')).toHaveTextContent('Waived on 19.11.2026: First late return')
    await waitFor(() => expect(screen.queryByTestId('patron-blocked')).not.toBeInTheDocument())
  })

  it('lists the unpaid fines in the refusal of a deactivation (FR-7)', async () => {
    renderApp('/patrons/mehmet')
    await userEvent.click(await screen.findByRole('button', { name: 'Deactivate' }))
    const refusal = await screen.findByTestId('refusal')
    expect(refusal).toHaveTextContent('Mehmet Kaya cannot be deactivated: 1 unpaid fine.')
    expect(refusal).toHaveTextContent('Fine: Late return of Dune (copy 1): 6,00 TL outstanding')
  })
})

describe('the queue (FR-33, FR-40)', () => {
  beforeEach(async () => {
    await put({
      copies: [copy('dune-1', 'dune', 1, 'HELD')],
      loans: [{ ...mehmetsLoan, returnDate: '2026-11-19' }],
      reservations: [
        reservation('r-z', 'dune', 'zeynep', '2026-11-08', { status: 'READY', copyId: 'dune-1', holdExpiryDate: '2026-11-22' }),
        reservation('r-a', 'dune', 'ali', '2026-11-09', { version: 12 }),
      ],
    })
    await goTo('2026-11-20')
  })

  it('cancels the Ready reservation: the copy is held for the next patron', async () => {
    renderApp('/reservations')
    expect(await screen.findByTestId('reservation-count')).toHaveTextContent('1 waiting · 1 ready for pickup')
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel the reservation of Zeynep Arslan' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel reservation' }))

    await waitFor(async () => expect(await db.reservations.get('r-a')).toMatchObject({ status: 'READY', holdExpiryDate: '2026-11-23' }))
    expect(await db.reservations.get('r-z')).toMatchObject({ status: 'CANCELLED' })
    expect(await db.copies.get('dune-1')).toMatchObject({ status: 'HELD' })
    await waitFor(() => expect(screen.getByTestId('reservation-count')).toHaveTextContent('0 waiting · 1 ready for pickup'))
  })

  it('refuses to renew while a patron is waiting (FR-33)', async () => {
    renderApp('/loans')
    const row = (await screen.findAllByTestId('loan-row')).find((r) => r.textContent?.includes('Elif Şahin'))!
    await userEvent.click(within(row).getByRole('button', { name: 'Renew' }))
    expect(await screen.findByTestId('refusal')).toHaveTextContent('Another patron is waiting for this item (reservation).')
  })

  it('shows a hold whose expiry date has passed (FR-39, ended by the next check)', async () => {
    await goTo('2026-11-23')
    renderApp('/reservations')
    const rows = await screen.findAllByTestId('reservation-row')
    const zeynepsRow = rows.find((r) => r.textContent?.includes('Zeynep Arslan'))!
    expect(within(zeynepsRow).getByTestId('reservation-status')).toHaveTextContent('Hold expired')
  })
})
