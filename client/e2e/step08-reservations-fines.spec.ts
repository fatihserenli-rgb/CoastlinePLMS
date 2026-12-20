import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// Step 8: UC-9 Assess Fine, UC-11 Reserve Media Item, UC-12 Manage Fines (FR-36 – FR-45) with the developer clock,
// following the RAD scenarios reserveHotRead and lateReturnWithFine.

const headers = { 'X-PLMS-Client': 'e2e' }

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: { commands: commands.map((c) => ({ id: crypto.randomUUID(), ...c })) },
  })
  const { results } = (await res.json()) as { results: { status: string; message?: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

async function setDate(request: APIRequestContext, date: string) {
  expect((await request.post('/api/dev/clock', { headers, data: { date } })).status()).toBe(200)
}

async function rows(request: APIRequestContext, type: string) {
  const pull = await (await request.get('/api/sync/pull?since=0&limit=1000')).json()
  const latest = new Map<string, Record<string, unknown>>()
  for (const c of pull.changes as { type: string; id: string; data: Record<string, unknown> }[]) {
    if (c.type === type) latest.set(c.id, c.data)
  }
  return [...latest.values()]
}

/** Dune with 2 copies, both on loan since 1 November (Mehmet: copy 1, Elif: copy 2); Zeynep and Ali wait to borrow. */
async function scenarioLibrary(request: APIRequestContext) {
  const ids = {
    dune: crypto.randomUUID(),
    dune1: crypto.randomUUID(),
    dune2: crypto.randomUUID(),
    mehmet: crypto.randomUUID(),
    elif: crypto.randomUUID(),
    zeynep: crypto.randomUUID(),
    ali: crypto.randomUUID(),
    mehmetsLoan: crypto.randomUUID(),
    elifsLoan: crypto.randomUUID(),
  }
  await setDate(request, '2026-11-01')
  await push(request, [
    {
      type: 'AddMediaItem',
      payload: {
        id: ids.dune,
        item: { kind: 'BOOK', title: 'Dune', authors: ['Frank Herbert'], tags: [] },
        firstCopy: { id: ids.dune1, shelfLocation: 'A3', condition: 'GOOD' },
      },
    },
  ])
  await push(request, [
    { type: 'AddCopy', payload: { id: ids.dune2, mediaItemId: ids.dune, shelfLocation: 'A3', condition: 'WORN' } },
    { type: 'AddPatron', payload: { id: ids.mehmet, name: 'Mehmet Kaya', email: 'mehmet@example.com' } },
    { type: 'AddPatron', payload: { id: ids.elif, name: 'Elif Şahin', phone: '0533 444 55 66' } },
    { type: 'AddPatron', payload: { id: ids.zeynep, name: 'Zeynep Arslan', email: 'zeynep@example.com' } },
    { type: 'AddPatron', payload: { id: ids.ali, name: 'Ali Demir', phone: '0533 444 55 77' } },
    { type: 'LendCopy', payload: { id: ids.mehmetsLoan, copyId: ids.dune1, patronId: ids.mehmet } },
    { type: 'LendCopy', payload: { id: ids.elifsLoan, copyId: ids.dune2, patronId: ids.elif } },
  ])
  return ids
}

test('scenarios reserveHotRead and lateReturnWithFine: queue, 6 TL fine, held for Zeynep, paid (UC-8, UC-9, UC-11, UC-12)', async ({
  page,
  context,
}) => {
  await createLoggedInAccount(context)
  const ids = await scenarioLibrary(context.request)

  // reserveHotRead: on 8 November Zeynep asks for Dune; both copies are on loan, so PLMS offers "Reserve"
  await setDate(context.request, '2026-11-08')
  await page.goto(`/catalog/${ids.dune}`)
  await expect(page.getByTestId('copies-summary')).toHaveText('0 available · 2 on loan')
  await page.getByRole('button', { name: 'Reserve' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Zeynep Arslan' }).click()
  await expect(dialog.getByTestId('reserve-position')).toContainText('Zeynep Arslan will be number 1 in the queue')
  await page.screenshot({ path: `e2e/.results/step08-reserve-${test.info().project.name}.png`, fullPage: true })
  await dialog.getByRole('button', { name: 'Reserve' }).click()
  const queue = page.getByTestId('item-reservations')
  await expect(queue.getByTestId('reservation-status')).toHaveText('Number 1 in the queue')

  // FR-33: Mehmet's loan cannot be renewed while Zeynep waits
  await page.goto(`/patrons/${ids.mehmet}`)
  await page.getByTestId('loan-row').filter({ hasText: 'Dune' }).getByRole('button', { name: 'Renew' }).click()
  await expect(page.getByTestId('refusal')).toContainText('Another patron is waiting for this item (reservation).')
  await page.keyboard.press('Escape')

  // lateReturnWithFine step 3: Mehmet returns copy 1 on 19 November – 3 × 2 TL = 6 TL
  await setDate(context.request, '2026-11-19')
  await page.reload()
  await expect(page.getByTestId('dev-clock-banner')).toContainText('19.11.2026')
  await page.getByTestId('loan-row').filter({ hasText: 'Dune' }).getByRole('button', { name: 'Return' }).click()
  await expect(dialog.getByTestId('return-fine')).toContainText(
    'A late fine of 6,00 TL will be recorded (3 days × 2,00 TL after 1 day of grace)',
  )
  // step 4: Zeynep is waiting, so copy 1 is held for her until 22 November
  await expect(dialog.getByTestId('return-hold')).toContainText('held for them until 22.11.2026')
  await page.screenshot({ path: `e2e/.results/step08-return-${test.info().project.name}.png`, fullPage: true })
  await dialog.getByRole('button', { name: 'Record return' }).click()

  // FR-44: the 6 TL fine is above the blocking threshold of 5 TL
  await expect(page.getByTestId('blocked-note')).toContainText('unpaid fines of 6,00 TL (blocking threshold 5,00 TL)')
  await expect(page.getByTestId('fine-total')).toContainText('6,00 TL unpaid')
  await expect(async () => {
    const fines = await rows(context.request, 'fine')
    expect(fines).toMatchObject([{ kind: 'LATE_RETURN', amount: 6, status: 'UNPAID', issueDate: '2026-11-19' }])
    const reservations = await rows(context.request, 'reservation')
    expect(reservations).toMatchObject([{ status: 'READY', copyId: ids.dune1, holdExpiryDate: '2026-11-22' }])
  }).toPass()

  // step 5: Mehmet pays 6 TL – the fine is Paid and Mehmet is Active again
  const fines = page.getByTestId('patron-fines')
  await fines.getByRole('button', { name: 'Pay' }).click()
  await expect(dialog.getByTestId('payment-preview')).toHaveText('The fine will be paid in full.')
  await dialog.getByRole('button', { name: 'Record payment' }).click()
  await expect(fines.getByTestId('fine-status')).toHaveText('Paid')
  await expect(page.getByTestId('patron-blocked')).toBeHidden()
  await expect(page.getByTestId('blocked-note')).toBeHidden()
  await page.screenshot({ path: `e2e/.results/step08-patron-${test.info().project.name}.png`, fullPage: true })

  // copy 1 is held for Zeynep; lending it to her fulfils the reservation (UC-7 step 6)
  await page.goto(`/catalog/${ids.dune}`)
  const first = page.getByTestId('copy-row').first()
  await expect(first).toContainText('Held')
  await expect(first.getByTestId('borrower')).toContainText('Held for Zeynep Arslan')
  await first.getByRole('button', { name: 'Lend copy 1' }).click()
  await expect(dialog.getByTestId('lend-held')).toContainText('held for Zeynep Arslan until 22.11.2026')
  await expect(dialog.getByTestId('lend-checks')).toContainText('Copy #1 is held for Zeynep Arslan')
  await dialog.getByRole('button', { name: 'Lend copy' }).click()
  await expect(first.getByTestId('borrower')).toContainText('Zeynep Arslan')
  await expect(queue.getByTestId('reservation-status')).toHaveText('Fulfilled')
  await expect(async () => {
    expect(await rows(context.request, 'reservation')).toMatchObject([{ status: 'FULFILLED', closedDate: '2026-11-19' }])
    expect(await rows(context.request, 'fine')).toMatchObject([{ status: 'PAID', outstandingAmount: 0 }])
  }).toPass()

  await page.goto('/fines?filter=ALL')
  await expect(page.getByTestId('fine-count')).toHaveText('0 open · 0,00 TL outstanding')
  await page.screenshot({ path: `e2e/.results/step08-fines-${test.info().project.name}.png`, fullPage: true })
})

test('a hold that is not picked up expires and goes to the next patron (FR-39)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await scenarioLibrary(context.request)
  await push(context.request, [
    { type: 'ReserveMediaItem', payload: { id: crypto.randomUUID(), mediaItemId: ids.dune, patronId: ids.zeynep } },
  ])
  await setDate(context.request, '2026-11-02')
  await push(context.request, [
    { type: 'ReserveMediaItem', payload: { id: crypto.randomUUID(), mediaItemId: ids.dune, patronId: ids.ali } },
  ])
  await setDate(context.request, '2026-11-10')
  await push(context.request, [{ type: 'ReturnCopy', payload: { id: ids.mehmetsLoan, lost: false } }])

  await page.goto('/reservations')
  await expect(page.getByTestId('reservation-count')).toHaveText('1 waiting · 1 ready for pickup')
  const zeynep = page.getByTestId('reservation-row').filter({ hasText: 'Zeynep Arslan' })
  await expect(zeynep).toContainText('copy #1 held until 13.11.2026')

  // the developer clock moves past the hold expiry date: the next synchronisation ends the hold
  await setDate(context.request, '2026-11-14')
  await page.reload()
  await expect(page.getByTestId('reservation-count')).toHaveText('0 waiting · 1 ready for pickup')
  const ali = page.getByTestId('reservation-row').filter({ hasText: 'Ali Demir' })
  await expect(ali).toContainText('copy #1 held until 17.11.2026')
  await page.getByText('History', { exact: true }).click()
  await expect(page.getByTestId('reservation-row').filter({ hasText: 'Zeynep Arslan' }).getByTestId('reservation-status')).toHaveText(
    'Expired',
  )
  await page.screenshot({ path: `e2e/.results/step08-reservations-${test.info().project.name}.png`, fullPage: true })
})

test('offline: a reservation and a payment made without connection are sent later (FR-79)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await scenarioLibrary(context.request)
  await setDate(context.request, '2026-11-19')
  await push(context.request, [{ type: 'ReturnCopy', payload: { id: ids.elifsLoan, lost: false } }])
  await push(context.request, [{ type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.dune2, patronId: ids.ali } }])
  await page.goto(`/patrons/${ids.elif}`)
  await expect(page.getByTestId('fine-total')).toContainText('6,00 TL unpaid')

  await context.setOffline(true)
  // a partial payment: PartiallyPaid, 4 TL left – not above the threshold of 5 TL
  await page.getByTestId('patron-fines').getByRole('button', { name: 'Pay' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Amount paid').fill('2')
  await expect(dialog.getByTestId('payment-preview')).toContainText('4,00 TL will remain outstanding')
  await dialog.getByRole('button', { name: 'Record payment' }).click()
  await expect(page.getByTestId('fine-total')).toContainText('4,00 TL unpaid')
  await expect(page.getByTestId('patron-blocked')).toBeHidden()

  // offline the app moves on without loading pages: through the link of the fine to the item
  await page.getByTestId('patron-fines').getByRole('link', { name: /Late return of Dune/ }).click()
  await page.getByRole('button', { name: 'Reserve' }).click()
  await dialog.getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Zeynep Arslan' }).click()
  await dialog.getByRole('button', { name: 'Reserve' }).click()
  await expect(page.getByTestId('item-reservations').getByTestId('reservation-status')).toHaveText('Number 1 in the queue')
  await expect(page.getByTestId('offline-banner')).toContainText('2 changes')

  await context.setOffline(false)
  await expect(page.getByTestId('offline-banner')).toBeHidden({ timeout: 15_000 })
  await expect(async () => {
    expect(await rows(context.request, 'fine')).toMatchObject([{ status: 'PARTIALLY_PAID', outstandingAmount: 4 }])
    expect(await rows(context.request, 'reservation')).toMatchObject([{ status: 'WAITING', patronId: ids.zeynep }])
  }).toPass({ timeout: 15_000 })
})
