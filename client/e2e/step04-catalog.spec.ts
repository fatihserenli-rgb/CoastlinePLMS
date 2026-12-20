import { randomUUID } from 'node:crypto'
import { expect, test, type BrowserContext } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// Step 4: search, filters, duplicates, scanning, removal, lost/found and copy history
// (FR-13, FR-14, FR-16 – FR-20, FR-34, UC-5, UC-6)

/** Adds items through the sync interface (faster than the form). */
async function addItems(context: BrowserContext, items: { item: object; copies: number }[]) {
  const commands = items.flatMap(({ item, copies }) => {
    const id = randomUUID()
    const at = new Date().toISOString()
    return [
      { id: randomUUID(), type: 'AddMediaItem', createdAt: at, payload: { id, item, firstCopy: { id: randomUUID(), condition: 'GOOD', shelfLocation: 'A3' } } },
      ...Array.from({ length: copies - 1 }, () => ({
        id: randomUUID(),
        type: 'AddCopy',
        createdAt: at,
        payload: { id: randomUUID(), mediaItemId: id, condition: 'WORN', shelfLocation: 'A4' },
      })),
    ]
  })
  const r = await context.request.post('/api/sync/push', { data: { commands }, headers: { 'X-PLMS-Client': 'e2e' } })
  expect(r.status()).toBe(200)
}

const DUNE = { kind: 'BOOK', title: 'Dune', authors: ['Frank Herbert'], isbn: '9780441013593', genre: 'Science fiction', tags: ['classic'] }
const SAPIENS = { kind: 'BOOK', title: 'Sapiens', authors: ['Yuval Noah Harari'], genre: 'History', tags: [] }
const INTERSTELLAR = { kind: 'DVD', title: 'Interstellar', director: 'Christopher Nolan', genre: 'Science fiction', tags: [] }

test.beforeEach(async ({ context }) => {
  await createLoggedInAccount(context)
  await addItems(context, [
    { item: DUNE, copies: 2 },
    { item: SAPIENS, copies: 1 },
    { item: INTERSTELLAR, copies: 1 },
  ])
})

test('UC-6: search and filters', async ({ page }) => {
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item')).toHaveCount(3)

  await page.getByLabel('Search the catalog').fill('HERBERT')
  await expect(page.getByTestId('catalog-item')).toHaveCount(1)
  await expect(page.getByTestId('catalog-count')).toHaveText('1 of 3 items')

  await page.getByLabel('Search the catalog').fill('science')
  await expect(page.getByTestId('catalog-item')).toHaveCount(2)
  await page.getByText('DVDs', { exact: true }).click()
  await expect(page.getByTestId('catalog-item')).toHaveCount(1)
  await expect(page.getByTestId('catalog-item')).toContainText('Interstellar')
  await page.screenshot({ path: `e2e/.results/step04-search-${test.info().project.name}.png` })

  await page.getByLabel('Search the catalog').fill('tolkien')
  await expect(page.getByTestId('catalog-no-match')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search and filters' }).click()
  await expect(page.getByTestId('catalog-item')).toHaveCount(3)
})

test('FR-13/14, scenario addSecondCopy: a scanned ISBN of an existing book adds a copy instead of a new item', async ({ page }) => {
  await page.goto('/scan')
  await page.getByLabel(/^ISBN/).fill('978-0-441-01359-3')
  await page.getByLabel(/^ISBN/).press('Enter') // like a USB barcode scanner
  const result = page.getByTestId('scan-result')
  await expect(result).toContainText('found in your catalog')
  await expect(result).toContainText('you already own 2 copies')
  await page.screenshot({ path: `e2e/.results/step04-scan-${test.info().project.name}.png` })

  await result.getByRole('link', { name: 'Add copy' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Shelf location').fill('B7')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('copy-row')).toHaveCount(3)
})

test('FR-13: an unknown ISBN starts "Add item" with the ISBN filled in', async ({ page }) => {
  await page.goto('/scan')
  await page.getByLabel(/^ISBN/).fill('9780062316097')
  await page.getByLabel(/^ISBN/).press('Enter')
  await page.getByTestId('scan-result').getByRole('link', { name: /Add as new book/ }).click()
  await expect(page.getByLabel('ISBN')).toHaveValue('9780062316097')
})

test('FR-14: typing an existing title and author warns about a duplicate', async ({ page }) => {
  await page.goto('/catalog/new')
  await page.getByLabel(/^Title/).fill('dune')
  const authors = page.getByLabel(/^Authors/).and(page.locator('input'))
  await authors.fill('frank herbert')
  await authors.press('Enter')
  await expect(page.getByTestId('duplicate-warning')).toContainText('“Dune” is already in your catalog (2 copies)')
  await page.getByTestId('duplicate-warning').getByRole('link', { name: 'Add a copy to it instead' }).click()
  await expect(page.getByRole('dialog')).toBeVisible() // the "Add copy" dialog of Dune
})

test('FR-34: lost and found are recorded in the history; FR-16: removal', async ({ page }) => {
  await page.goto('/catalog')
  await page.getByTestId('catalog-item').filter({ hasText: 'Dune' }).click()
  await expect(page.getByTestId('copy-row')).toHaveCount(2)

  await page.getByLabel('Actions for copy 1').click()
  await page.getByRole('menuitem', { name: 'Mark as lost' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Record as lost' }).click()
  await expect(page.getByTestId('copy-row').first()).toContainText('Lost')
  await expect(page.getByTestId('copies-summary')).toHaveText('1 available · 1 lost')
  // the catalog list and the inventory (step 10) show it too
  await page.goto('/catalog')
  const dune = page.getByTestId('catalog-item').filter({ hasText: 'Dune' })
  await expect(dune.getByTestId('availability')).toHaveText('1 of 2 available')
  await expect(dune).toContainText('1 lost')
  await page.goto('/reports/inventory')
  await expect(page.getByTestId('inv-lost')).toContainText('1')
  await page.goto('/catalog')
  await dune.click()

  await page.getByLabel('Actions for copy 1').click()
  await page.getByRole('menuitem', { name: 'Mark as found' }).click()
  await expect(page.getByTestId('copy-row').first()).toContainText('Available')
  const history = page.getByTestId('history')
  await expect(history).toContainText('Recorded as lost')
  await expect(history).toContainText('Found again, available')

  await page.getByLabel('Actions for copy 2').click()
  await page.getByRole('menuitem', { name: 'Remove' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByTestId('copy-row')).toHaveCount(1)
  await page.screenshot({ path: `e2e/.results/step04-history-${test.info().project.name}.png`, fullPage: true })

  await page.getByRole('button', { name: 'Remove' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
  await expect(page).toHaveURL(/\/catalog$/)
  await expect(page.getByTestId('catalog-item')).toHaveCount(2)
})
