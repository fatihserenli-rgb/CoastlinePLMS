import { readFile } from 'node:fs/promises'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createLoggedInAccount, PASSWORD } from './helpers'

// Step 14: UC-19 Back Up, Import and Export Data (FR-67 – FR-69, FR-77, NFR-5, NFR-7) and the deletion of personal
// data (NFR-26, KVKK).

const headers = { 'X-PLMS-Client': 'e2e' }

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: { commands: commands.map((c) => ({ id: crypto.randomUUID(), ...c })) },
  })
  const { results } = (await res.json()) as { results: { status: string; message?: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

const book = (id: string, title: string, author: string) => ({
  type: 'AddMediaItem',
  payload: {
    id,
    item: { kind: 'BOOK', title, authors: [author], tags: [] },
    firstCopy: { id: crypto.randomUUID(), shelfLocation: 'A3', condition: 'GOOD', acquisitionDate: null },
  },
})

/** Headless Chromium has no "Save as" window: the file is downloaded (as in Firefox and Safari). */
async function withoutSavePicker(page: Page) {
  await page.addInitScript(() => {
    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
}

test('back up, change, restore – and a damaged file changes nothing (FR-67, FR-68, UC-19 3a)', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  await withoutSavePicker(page)
  await createLoggedInAccount(context)
  await push(context.request, [book(crypto.randomUUID(), 'Dune', 'Frank Herbert')])

  await page.goto('/settings')
  const card = page.getByTestId('data-card')
  const download = page.waitForEvent('download')
  await card.getByRole('button', { name: 'Back up' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^plms-backup-\d{4}-\d{2}-\d{2}\.json$/)
  const backup = await readFile(await file.path())
  expect(JSON.parse(backup.toString('utf8'))).toMatchObject({ format: 'plms-backup', counts: { media_item: 1 } })

  // after the backup a book is added
  await push(context.request, [book(crypto.randomUUID(), 'Neuromancer', 'William Gibson')])
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item')).toHaveCount(2)

  // a damaged file: refused, the data stays
  await page.goto('/settings')
  const damaged = backup.toString('utf8').replace('"Dune"', '"Dume"')
  await card.locator('input[type="file"][accept*="json"]').setInputFiles({
    name: 'damaged.json',
    mimeType: 'application/json',
    buffer: Buffer.from(damaged),
  })
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click()
  await expect(card.getByText('The backup file is damaged.')).toBeVisible()

  // the real backup: the library is as it was
  await card.locator('input[type="file"][accept*="json"]').setInputFiles({
    name: 'plms-backup.json',
    mimeType: 'application/json',
    buffer: backup,
  })
  const confirm = page.getByRole('dialog')
  await expect(confirm).toContainText('1 item, 1 copy, 0 patrons, 0 loans')
  await page.screenshot({ path: `e2e/.results/step14-restore-${test.info().project.name}.png`, fullPage: true })
  await confirm.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByText(/replaced the data of your library/)).toBeVisible()
  // the data before the restore is an automatic backup now
  await expect(card.getByTestId('auto-backup')).toHaveCount(1)
  await expect(card.getByTestId('auto-backup')).toContainText('before a restore')

  await page.getByRole('link', { name: 'Catalog' }).first().click()
  await expect(page.getByTestId('catalog-item')).toHaveCount(1, { timeout: 15_000 })
  await expect(page.getByTestId('catalog-item')).toContainText('Dune')
})

test('export to CSV and import a catalog with rows that cannot be imported (FR-69, FR-77)', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000)
  await withoutSavePicker(page)
  await createLoggedInAccount(context)
  await push(context.request, [book(crypto.randomUUID(), 'Dune', 'Frank Herbert')])
  await page.goto('/settings')
  const card = page.getByTestId('data-card')

  const download = page.waitForEvent('download')
  await card.getByRole('button', { name: 'Export to CSV' }).click()
  expect((await download).suggestedFilename()).toMatch(/^plms-export-.*\.zip$/)

  const csv = [
    'Type,Title,Authors,Director,Runtime (minutes),Shelf,Condition',
    'Book,Neuromancer,William Gibson,,,B1,Good',
    'Book,Neuromancer,William Gibson,,,B2,Worn',
    'DVD,Interstellar,,Christopher Nolan,169,D1,New',
    'Magazine,National Geographic,,,,,',
    'Book,Dune,Frank Herbert,,,A9,Good',
  ].join('\n')
  await card.locator('input[type="file"][accept*="csv"]').setInputFiles({
    name: 'catalog.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  const dialog = page.getByRole('dialog', { name: 'Import finished' })
  await expect(dialog.getByTestId('import-summary')).toHaveText('2 items with 3 copies imported from 5 rows.')
  await expect(dialog.getByTestId('import-problem')).toHaveCount(2)
  await expect(dialog.getByTestId('import-problem').first()).toContainText('The type “Magazine” is unknown')
  await page.screenshot({ path: `e2e/.results/step14-import-${test.info().project.name}.png`, fullPage: true })
  await dialog.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('link', { name: 'Catalog' }).first().click()
  await expect(page.getByTestId('catalog-item')).toHaveCount(3, { timeout: 15_000 })
})

test('the daily backup (developer tools) and the deletion of personal data (NFR-7, NFR-26)', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000)
  await createLoggedInAccount(context)
  const can = crypto.randomUUID()
  await push(context.request, [
    { type: 'AddPatron', payload: { id: can, name: 'Can Demir', email: 'can@example.com' } },
    { type: 'DeactivatePatron', payload: { id: can } },
  ])

  await page.goto('/settings')
  await page.getByRole('button', { name: 'Make the daily backup now' }).click()
  await expect(page.getByTestId('data-card').getByTestId('auto-backup')).toHaveCount(1)

  // KVKK: Can will not borrow again; his personal data is deleted
  await page.goto(`/patrons/${can}`)
  await page.getByRole('button', { name: 'Delete personal data' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete personal data' }).click()
  await expect(page.getByRole('heading', { name: 'Deleted patron' })).toBeVisible()
  await expect(async () => {
    const pull = await (await context.request.get('/api/sync/pull?since=0&limit=1000')).json()
    const p = (pull.changes as { id: string; data: { name: string; email: string | null } }[])
      .filter((c) => c.id === can)
      .at(-1)!.data
    expect(p).toMatchObject({ name: 'Deleted patron', email: null })
  }).toPass()
})

test('deleting the account removes everything (NFR-26)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  await push(context.request, [book(crypto.randomUUID(), 'Dune', 'Frank Herbert')])
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Delete account…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete the account?' })
  await dialog.getByLabel('Your password').fill(PASSWORD)
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE')
  await dialog.getByRole('button', { name: 'Delete account and data' }).click()
  await expect(page.getByTestId('deleted-note')).toBeVisible()
  expect((await context.request.get('/api/auth/me')).status()).toBe(401)
})
