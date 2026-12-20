import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// Step 7: UC-7 Lend Copy, UC-8 Return Copy, UC-10 Renew Loan (FR-27 – FR-35) with the developer clock,
// following the RAD scenarios lendDune and lateReturnWithFine.

const headers = { 'X-PLMS-Client': 'e2e' }

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: {
      commands: commands.map((c) => ({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...c })),
    },
  })
  const { results } = (await res.json()) as { results: { status: string; message?: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

async function setDate(request: APIRequestContext, date: string) {
  expect((await request.post('/api/dev/clock', { headers, data: { date } })).status()).toBe(200)
}

const book = (id: string, title: string, copies: string[]) => [
  {
    type: 'AddMediaItem',
    payload: {
      id,
      item: { kind: 'BOOK', title, authors: ['Somebody'], tags: [] },
      firstCopy: { id: copies[0], shelfLocation: 'A3', condition: 'GOOD' },
    },
  },
  ...copies.slice(1).map((c) => ({ type: 'AddCopy', payload: { id: c, mediaItemId: id, shelfLocation: 'A3', condition: 'WORN' } })),
]

/** The library of the scenarios: Dune with 2 copies; Mehmet already has 2 loans (renewed, due 29.11.). */
async function scenarioLibrary(request: APIRequestContext) {
  const ids = {
    dune: crypto.randomUUID(),
    dune1: crypto.randomUUID(),
    dune2: crypto.randomUUID(),
    mehmet: crypto.randomUUID(),
    elif: crypto.randomUUID(),
  }
  const neuro = crypto.randomUUID()
  const neuro1 = crypto.randomUUID()
  const sapiens = crypto.randomUUID()
  const sapiens1 = crypto.randomUUID()
  const loans = [crypto.randomUUID(), crypto.randomUUID()]
  await setDate(request, '2026-11-01')
  await push(request, [
    ...book(ids.dune, 'Dune', [ids.dune1, ids.dune2]),
    ...book(neuro, 'Neuromancer', [neuro1]),
    ...book(sapiens, 'Sapiens', [sapiens1]),
    { type: 'AddPatron', payload: { id: ids.mehmet, name: 'Mehmet Kaya', email: 'mehmet@example.com' } },
    { type: 'AddPatron', payload: { id: ids.elif, name: 'Elif Şahin', phone: '0533 444 55 66' } },
    { type: 'LendCopy', payload: { id: loans[0], copyId: neuro1, patronId: ids.mehmet } },
    { type: 'LendCopy', payload: { id: loans[1], copyId: sapiens1, patronId: ids.mehmet } },
    { type: 'RenewLoan', payload: { id: loans[0] } },
    { type: 'RenewLoan', payload: { id: loans[1] } },
  ])
  return ids
}

test('scenarios lendDune and lateReturnWithFine: lend, overdue, blocked, return (UC-7, UC-8)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await scenarioLibrary(context.request)

  // lendDune: on 1 November Ayşe opens Dune and lends copy 1 to Mehmet
  await page.goto('/catalog')
  await page.getByLabel('Search the catalog').fill('dune')
  await page.getByTestId('catalog-item').filter({ hasText: 'Dune' }).click()
  await expect(page.getByTestId('copy-row')).toHaveCount(2)

  // NFR-1: four interactions after the item has been found
  await page.getByRole('button', { name: 'Lend copy 1' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Mehmet Kaya' }).click()
  await expect(dialog.getByTestId('lend-checks')).toContainText('Mehmet Kaya is active and not blocked')
  await expect(dialog.getByTestId('lend-checks')).toContainText('2 of 5 allowed loans')
  await expect(dialog.getByTestId('due-date')).toHaveText('15.11.2026')
  await page.screenshot({ path: `e2e/.results/step07-lend-${test.info().project.name}.png`, fullPage: true })
  await dialog.getByRole('button', { name: 'Lend copy' }).click()

  const first = page.getByTestId('copy-row').first()
  await expect(first).toContainText('On loan')
  await expect(first.getByTestId('borrower')).toContainText('Mehmet Kaya')

  // Elif borrows copy 2: no copy of Dune is available any more
  await page.getByRole('button', { name: 'Lend copy 2' }).click()
  await dialog.getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Elif Şahin' }).click()
  await dialog.getByRole('button', { name: 'Lend copy' }).click()
  await expect(page.getByTestId('copies-summary')).toHaveText('0 available · 2 on loan')

  // lateReturnWithFine step 2: on 16 November (developer clock in the settings) Mehmet is blocked
  await page.goto('/settings')
  const tools = page.getByTestId('dev-tools-card')
  await tools.getByLabel('Go to date').fill('2026-11-16')
  await tools.getByRole('button', { name: 'Set date' }).click()
  await expect(tools.getByTestId('dev-clock-date')).toContainText('16.11.2026')
  await expect(page.getByTestId('dev-clock-banner')).toContainText('16.11.2026')

  await page.goto(`/patrons/${ids.mehmet}`)
  await expect(page.getByTestId('patron-blocked')).toBeVisible()
  await expect(page.getByTestId('loan-allowance')).toHaveText('3 of 5 allowed loans')
  const duneLoan = page.getByTestId('loan-row').filter({ hasText: 'Dune' })
  await expect(duneLoan.getByTestId('loan-status')).toHaveText('1 day overdue')

  // FR-33 / decision 5: a blocked patron cannot renew
  await duneLoan.getByRole('button', { name: 'Renew' }).click()
  await expect(page.getByTestId('refusal')).toContainText('Mehmet Kaya is blocked: 1 overdue loan.')
  await page.keyboard.press('Escape')

  // step 3: Mehmet returns copy 1 on 19 November
  await setDate(context.request, '2026-11-19')
  await page.reload()
  await expect(page.getByTestId('dev-clock-banner')).toContainText('19.11.2026')
  await page.getByTestId('loan-row').filter({ hasText: 'Dune' }).getByRole('button', { name: 'Return' }).click()
  await expect(dialog.getByTestId('return-late')).toContainText('4 days late')
  await dialog.getByRole('button', { name: 'Record return' }).click()
  await expect(page.getByTestId('loan-row').filter({ hasText: 'Dune' })).toContainText('returned 19.11.2026')
  // step 8: no overdue loan any more, but the late fine of 6 TL keeps Mehmet blocked
  await expect(page.getByTestId('blocked-note')).toContainText('unpaid fines of 6,00 TL')

  // the server has closed the loan with its own date (FR-30)
  await expect(async () => {
    const pull = await (await context.request.get('/api/sync/pull?since=0&limit=1000')).json()
    const loans = pull.changes.filter((c: { type: string; data: { copyId: string } }) => c.type === 'loan' && c.data.copyId === ids.dune1)
    expect(loans.at(-1).data).toMatchObject({ loanDate: '2026-11-01', dueDate: '2026-11-15', returnDate: '2026-11-19' })
  }).toPass()

  await page.goto('/loans')
  await expect(page.getByTestId('loan-count')).toHaveText('3 active · 1 overdue') // Elif's loan of copy 2 is overdue too
  await page.screenshot({ path: `e2e/.results/step07-loans-${test.info().project.name}.png`, fullPage: true })
})

test('FR-7: a patron with an active loan cannot be deactivated; renewing extends the due date (UC-10)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await scenarioLibrary(context.request)
  await push(context.request, [{ type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.dune1, patronId: ids.mehmet } }])

  await page.goto(`/patrons/${ids.mehmet}`)
  await expect(page.getByTestId('loan-row')).toHaveCount(3)
  await page.getByRole('button', { name: 'Deactivate' }).click()
  const refusal = page.getByTestId('refusal')
  await expect(refusal).toContainText('Mehmet Kaya cannot be deactivated: 3 active loans.')
  await expect(refusal).toContainText('Dune (copy 1), due 15.11.2026')
  await page.keyboard.press('Escape')

  const dune = page.getByTestId('loan-row').filter({ hasText: 'Dune' })
  await dune.getByRole('button', { name: 'Renew' }).click()
  await expect(page.getByTestId('renew-preview')).toContainText('until 29.11.2026 instead of 15.11.2026')
  await page.getByRole('dialog').getByRole('button', { name: 'Renew' }).click()
  await expect(dune).toContainText('due 29.11.2026')
  await expect(dune).toContainText('renewed 1 of 2')
})

test('offline: a loan made without connection is sent later (FR-79)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await scenarioLibrary(context.request)
  await page.goto(`/catalog/${ids.dune}`)
  await expect(page.getByTestId('copy-row')).toHaveCount(2)

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Lend copy 2' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Elif Şahin' }).click()
  await dialog.getByRole('button', { name: 'Lend copy' }).click()
  await expect(page.getByTestId('copy-row').nth(1)).toContainText('On loan')
  await expect(page.getByTestId('offline-banner')).toContainText('1 change')

  await context.setOffline(false)
  await expect(page.getByTestId('offline-banner')).toBeHidden({ timeout: 15_000 })
  await expect(async () => {
    const pull = await (await context.request.get('/api/sync/pull?since=0&limit=1000')).json()
    expect(
      pull.changes.some((c: { type: string; data: { copyId: string; patronId: string } }) => c.type === 'loan' && c.data.copyId === ids.dune2 && c.data.patronId === ids.elif),
    ).toBe(true)
  }).toPass({ timeout: 15_000 })
})
