import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// Step 10: the dashboard of Figure 3.16, UC-13 Monitor Inventory (FR-46 – FR-48) and UC-17 View Reports (FR-64).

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

const book = (id: string, title: string, firstCopy: string, lowStockThreshold = 0) => ({
  type: 'AddMediaItem',
  payload: {
    id,
    item: { kind: 'BOOK', title, authors: ['Somebody'], tags: [], lowStockThreshold },
    firstCopy: { id: firstCopy, shelfLocation: 'A1', condition: 'GOOD' },
  },
})

/**
 * Dune (2 copies, threshold 1), The Hobbit (1 copy) and Sapiens; Can returned Sapiens late in October (a fine of 8 TL),
 * Elif borrows Dune on 25 October, Mehmet on 1 November; Zeynep waits for Dune.
 */
async function library(request: APIRequestContext) {
  const id = () => crypto.randomUUID()
  const ids = { dune: id(), dune1: id(), dune2: id(), hobbit: id(), hobbit1: id(), sapiens: id(), sapiens1: id() }
  const p = { mehmet: id(), elif: id(), zeynep: id(), can: id() }
  const sapiensLoan = id()
  await setDate(request, '2026-10-01')
  await push(request, [book(ids.dune, 'Dune', ids.dune1, 1)])
  await push(request, [
    { type: 'AddCopy', payload: { id: ids.dune2, mediaItemId: ids.dune, shelfLocation: 'A1', condition: 'GOOD' } },
    book(ids.hobbit, 'The Hobbit', ids.hobbit1),
    book(ids.sapiens, 'Sapiens', ids.sapiens1),
    { type: 'AddPatron', payload: { id: p.mehmet, name: 'Mehmet Kaya', email: 'mehmet@example.com' } },
    { type: 'AddPatron', payload: { id: p.elif, name: 'Elif Şahin', phone: '0533 444 55 66' } },
    { type: 'AddPatron', payload: { id: p.zeynep, name: 'Zeynep Ak', email: 'zeynep@example.com' } },
    { type: 'AddPatron', payload: { id: p.can, name: 'Can Demir', email: 'can@example.com' } },
    { type: 'LendCopy', payload: { id: sapiensLoan, copyId: ids.sapiens1, patronId: p.can } },
  ])
  await setDate(request, '2026-10-20') // 5 days late: (5 - 1) × 2 TL
  await push(request, [{ type: 'ReturnCopy', payload: { id: sapiensLoan, lost: false } }])
  await setDate(request, '2026-10-25')
  await push(request, [{ type: 'LendCopy', payload: { id: id(), copyId: ids.dune2, patronId: p.elif } }]) // due 08.11.
  await setDate(request, '2026-11-01')
  await push(request, [{ type: 'LendCopy', payload: { id: id(), copyId: ids.dune1, patronId: p.mehmet } }]) // due 15.11.
  await push(request, [{ type: 'ReserveMediaItem', payload: { id: id(), mediaItemId: ids.dune, patronId: p.zeynep } }])
  await setDate(request, '2026-11-13')
  return { ...ids, ...p }
}

test('dashboard of Figure 3.16: numbers, due soon, notifications, Lend and Return (UC-7, UC-8)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await library(context.request)
  await page.goto('/')
  await expect(page.getByTestId('count-books')).toContainText('3')
  await expect(page.getByTestId('count-on-loan')).toContainText('2')
  await expect(page.getByTestId('count-overdue')).toContainText('1') // Elif's Dune, due 08.11.
  await expect(page.getByTestId('count-reservations')).toContainText('1')
  await expect(page.getByTestId('count-fines')).toContainText('1')
  const due = page.getByTestId('due-soon-row')
  await expect(due).toHaveCount(2)
  await expect(due.nth(0)).toContainText('Elif Şahin')
  await expect(due.nth(0)).toContainText('5 days overdue')
  await expect(due.nth(1)).toContainText('due in 2 days')
  await expect(page.getByTestId('dashboard-notification').first()).toBeVisible()
  await page.screenshot({ path: `e2e/.results/step10-dashboard-${test.info().project.name}.png`, fullPage: true })

  // Lend: The Hobbit to Mehmet, from the dashboard
  await page.getByRole('button', { name: 'Lend', exact: true }).click()
  await page.getByRole('dialog', { name: 'Lend a copy' }).getByLabel('Item').fill('hobbit')
  await page.getByRole('option', { name: /^The Hobbit/ }).click()
  const lend = page.getByRole('dialog', { name: 'Lend “The Hobbit”' })
  await lend.getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Mehmet Kaya' }).click()
  await lend.getByRole('button', { name: 'Lend copy' }).click()
  await expect(page.getByTestId('count-on-loan')).toContainText('3')

  // Return: Elif's Dune; it is held for Zeynep
  await page.getByRole('button', { name: 'Return', exact: true }).click()
  await page.getByRole('dialog', { name: 'Return a copy' }).getByLabel('Loan').fill('elif')
  await page.getByRole('option', { name: /Dune \(copy 2\) – Elif Şahin/ }).click()
  const ret = page.getByRole('dialog', { name: 'Return copy' })
  await expect(ret.getByTestId('return-hold')).toContainText('Zeynep Ak')
  await ret.getByRole('button', { name: 'Record return' }).click()
  await expect(page.getByTestId('count-overdue')).toContainText('0')

  // the search of the header
  await page.getByLabel('Search the catalog').fill('sapiens')
  await page.getByLabel('Search the catalog').press('Enter')
  await expect(page).toHaveURL(/\/catalog\?q=sapiens$/)
  await expect(page.getByTestId('catalog-item')).toHaveCount(1)
  expect(ids.dune).toBeTruthy()
})

test('inventory and reports (UC-13, UC-17)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await library(context.request)

  // UC-13: from the catalog to the inventory
  await page.goto('/catalog')
  if (test.info().project.name === 'desktop') await page.getByRole('link', { name: 'Inventory' }).click()
  else await page.goto('/reports/inventory')
  const inv = page.getByTestId('report-inventory')
  await expect(inv.getByTestId('inv-items')).toContainText('3')
  await expect(inv.getByTestId('inv-copies')).toContainText('4')
  await expect(inv.getByTestId('inv-on-loan')).toContainText('2')
  await expect(inv.getByTestId('inv-overdue')).toContainText('1')
  // FR-48: Dune has 0 of 2 available, threshold 1
  const low = inv.getByTestId('low-stock-row')
  await expect(low).toHaveCount(1)
  await expect(low).toContainText('Dune')
  await expect(low).toContainText('0 of 2')
  await page.screenshot({ path: `e2e/.results/step10-inventory-${test.info().project.name}.png`, fullPage: true })
  // UC-13 step 4: the threshold is changed
  await low.getByRole('button', { name: 'Change threshold' }).click()
  await page.getByRole('dialog').getByLabel('Threshold').fill('0')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(inv.getByTestId('low-stock-row')).toHaveCount(0)
  // the numbers lead to their views (fix after manual testing)
  await inv.getByTestId('inv-overdue').click()
  await expect(page).toHaveURL(/\/loans\?filter=OVERDUE$/)
  await expect(page.getByTestId('loan-row')).toHaveCount(1)
  await page.goto('/reports/inventory')

  // FR-64: the five reports
  await page.getByRole('tab', { name: 'Overdue loans' }).click()
  await expect(page).toHaveURL(/\/reports\/overdue$/)
  // Elif's Dune: due 08.11., 5 days late on 13.11. → (5 - 1) × 2 TL
  await expect(page.getByTestId('report-summary')).toHaveText('1 overdue loan · fines so far 8,00 TL')
  await page.getByRole('tab', { name: 'Outstanding fines' }).click()
  await expect(page.getByTestId('report-summary')).toHaveText('1 patron owe 8,00 TL (all time)')
  await expect(page.getByTestId('report-row')).toContainText('Late return of Sapiens (copy 1)')
  await page.getByRole('tab', { name: 'Most borrowed' }).click()
  await expect(page.getByTestId('report-row').first()).toContainText('Dune')
  await expect(page.getByTestId('report-row').first()).toContainText('2 loans')
  await expect(page.getByTestId('report-row')).toHaveCount(2) // Dune 2, Sapiens 1 (this year)
  await page.screenshot({ path: `e2e/.results/step10-most-borrowed-${test.info().project.name}.png`, fullPage: true })
  await page.getByRole('tab', { name: 'Patron history' }).click()
  await page.getByTestId('report-patron').getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Can Demir' }).click()
  await expect(page.getByTestId('ph-loans')).toContainText('1')
  await expect(page.getByTestId('ph-late')).toContainText('1')
  await expect(page.getByTestId('ph-owed')).toContainText('8,00 TL')
  await page.getByRole('tab', { name: 'Reading statistics' }).click()
  // no reading sessions in this library (step 12 fills the statistics; see step12-progress.spec.ts)
  await expect(page.getByTestId('empty-report')).toContainText('No reading or viewing sessions in this period')
  expect(ids.elif).toBeTruthy()
})
