import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createLoggedInAccount, PASSWORD } from './helpers'

// Step 13: UC-23 4a / FR-81 (conflicts between devices, ConflictDialog), UC-24 / FR-82 (devices, signing a device
// out), NFR-6 (no change made offline is lost) and the scenario logReadingOnTheTrain with two devices.

const headers = { 'X-PLMS-Client': 'e2e' }

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: { commands: commands.map((c) => ({ id: crypto.randomUUID(), ...c })) },
  })
  const { results } = (await res.json()) as { results: { status: string; message?: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

/** A second device of the same account (the "other device"). */
async function secondDevice(browser: Browser, email: string, name: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  const r = await context.request.post('/api/auth/login', {
    data: { email, password: PASSWORD, deviceName: name, platform: 'Android' },
    headers,
  })
  expect(r.status()).toBe(200)
  return { context, page: await context.newPage() }
}

/** Dune with one copy; the patrons Mehmet Kaya and Elif Şahin. */
async function library(request: APIRequestContext) {
  const ids = { dune: crypto.randomUUID(), copy: crypto.randomUUID(), mehmet: crypto.randomUUID(), elif: crypto.randomUUID() }
  await push(request, [
    {
      type: 'AddMediaItem',
      payload: {
        id: ids.dune,
        item: { kind: 'BOOK', title: 'Dune', authors: ['Frank Herbert'], tags: [] },
        firstCopy: { id: ids.copy, shelfLocation: 'A3', condition: 'GOOD', acquisitionDate: null },
      },
    },
    { type: 'AddPatron', payload: { id: ids.mehmet, name: 'Mehmet Kaya', email: 'mehmet@example.com' } },
    { type: 'AddPatron', payload: { id: ids.elif, name: 'Elif Şahin', phone: '0533 444 55 66' } },
  ])
  return ids
}

async function lendCopy1(page: Page, patron: string) {
  await page.getByRole('button', { name: 'Lend copy 1' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Patron').click()
  await page.getByRole('option', { name: patron }).click()
  await dialog.getByRole('button', { name: 'Lend copy' }).click()
  await expect(page.getByTestId('copy-row').first().getByTestId('borrower')).toContainText(patron)
}

test('two devices lend the same copy offline: the librarian keeps one loan (FR-81, UC-23 4a)', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(90_000)
  const email = await createLoggedInAccount(context)
  const ids = await library(context.request)
  const phone = await secondDevice(browser, email, 'Pixel 7')

  // both devices have the library, then lose the connection
  await page.goto(`/catalog/${ids.dune}`)
  await phone.page.goto(`/catalog/${ids.dune}`)
  await expect(page.getByRole('button', { name: 'Lend copy 1' })).toBeVisible()
  await expect(phone.page.getByRole('button', { name: 'Lend copy 1' })).toBeVisible()
  await context.setOffline(true)
  await phone.context.setOffline(true)

  // the laptop lends copy 1 to Mehmet, the phone to Elif
  await lendCopy1(page, 'Mehmet Kaya')
  await lendCopy1(phone.page, 'Elif Şahin')

  // the laptop comes online first: its loan is saved
  await context.setOffline(false)
  await expect(page.getByTestId('not-synced')).toBeHidden({ timeout: 15_000 })
  // then the phone: its loan conflicts
  await phone.context.setOffline(false)
  const banner = phone.page.getByTestId('conflict-banner')
  await expect(banner).toBeVisible({ timeout: 15_000 })
  // until the librarian decides, the phone shows the version of the server
  await expect(phone.page.getByTestId('copy-row').first().getByTestId('borrower')).toContainText('Mehmet Kaya')
  await banner.getByRole('button', { name: 'Resolve' }).click()
  const dialog = phone.page.getByRole('dialog', { name: 'Resolve conflicts' })
  await expect(dialog.getByTestId('conflict-mine')).toContainText('Lent to Elif Şahin')
  await expect(dialog.getByTestId('conflict-theirs')).toContainText('Lent to Mehmet Kaya')
  await phone.page.screenshot({ path: `e2e/.results/step13-conflict-${test.info().project.name}.png`, fullPage: true })

  // she keeps the loan made on the phone: the loan to Mehmet is cancelled
  await dialog.getByRole('button', { name: "Keep this device's version" }).click()
  await expect(banner).toBeHidden()
  await phone.page.keyboard.press('Escape')
  await expect(phone.page.getByTestId('copy-row').first().getByTestId('borrower')).toContainText('Elif Şahin', {
    timeout: 15_000,
  })
  // the laptop shows it as well (live update)
  await expect(page.getByTestId('copy-row').first().getByTestId('borrower')).toContainText('Elif Şahin', {
    timeout: 15_000,
  })
  await phone.context.close()
})

test('the same title changed on two devices: the version of the other device is kept (FR-81)', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(90_000)
  const email = await createLoggedInAccount(context)
  const ids = await library(context.request)
  const phone = await secondDevice(browser, email, 'Pixel 7')

  await page.goto(`/catalog/${ids.dune}/edit`)
  await phone.page.goto(`/catalog/${ids.dune}/edit`)
  await expect(page.getByLabel(/^Title/)).toHaveValue('Dune')
  await expect(phone.page.getByLabel(/^Title/)).toHaveValue('Dune')
  await context.setOffline(true)
  await phone.context.setOffline(true)
  await page.getByLabel(/^Title/).fill('Dune (1965)')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Dune (1965)' })).toBeVisible()
  await phone.page.getByLabel(/^Title/).fill('Dune – Deluxe')
  await phone.page.getByLabel('Genre').fill('Science fiction')
  await phone.page.getByRole('button', { name: 'Save' }).click()
  await expect(phone.page.getByRole('heading', { name: 'Dune – Deluxe' })).toBeVisible()

  await context.setOffline(false)
  await expect(page.getByTestId('not-synced')).toBeHidden({ timeout: 15_000 })
  await phone.context.setOffline(false)
  const banner = phone.page.getByTestId('conflict-banner')
  await expect(banner).toBeVisible({ timeout: 15_000 })
  await banner.getByRole('button', { name: 'Resolve' }).click()
  const dialog = phone.page.getByRole('dialog', { name: 'Resolve conflicts' })
  await expect(dialog.getByTestId('conflict-field')).toHaveText('TitleDune – DeluxeDune (1965)')
  await expect(dialog).toContainText('Your other changes (Genre) did not conflict')
  await dialog.getByRole('button', { name: 'Keep the other version' }).click()
  await expect(banner).toBeHidden()
  await phone.page.keyboard.press('Escape')

  // the title of the laptop stays; the genre of the phone is saved too
  await expect(phone.page.getByRole('heading', { name: 'Dune (1965)' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Science fiction')).toBeVisible({ timeout: 15_000 })
  await phone.context.close()
})

test('the device list: a lost phone is signed out and removes its data (FR-82, UC-24)', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(60_000)
  const email = await createLoggedInAccount(context)
  await library(context.request)
  const phone = await secondDevice(browser, email, 'Pixel 7')
  await phone.page.goto('/catalog')
  await expect(phone.page.getByTestId('catalog-item')).toHaveCount(1)

  await page.goto('/settings')
  const card = page.getByTestId('devices-card')
  const devices = card.getByTestId('device')
  await expect(devices).toHaveCount(2)
  await expect(devices.filter({ hasText: 'This device' })).toHaveCount(1)
  const other = devices.filter({ hasText: 'Pixel 7' })
  await expect(other).toContainText('Android · last synchronised')
  await page.screenshot({ path: `e2e/.results/step13-devices-${test.info().project.name}.png`, fullPage: true })
  await other.getByRole('button', { name: 'Sign out Pixel 7' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(devices).toHaveCount(1)

  // UC-24 step 4: the phone notices it at its next request and removes the library
  await phone.page.reload()
  await expect(phone.page.getByTestId('signed-out-note')).toBeVisible()
  const items = await phone.page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open('plms')
        req.onsuccess = () => {
          const c = req.result.transaction('items', 'readonly').objectStore('items').count()
          c.onsuccess = () => {
            resolve(c.result)
            req.result.close()
          }
        }
      }),
  )
  expect(items).toBe(0)
  await phone.context.close()
})

test('scenario logReadingOnTheTrain: changes made offline on the phone reach the laptop (UC-23, NFR-6)', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(90_000)
  const email = await createLoggedInAccount(context)
  const wind = crypto.randomUUID()
  await push(context.request, [
    {
      type: 'AddMediaItem',
      payload: { id: wind, item: { kind: 'BOOK', title: 'The Name of the Wind', authors: ['Patrick Rothfuss'], pageCount: 662, tags: [] } },
    },
    { type: 'LogSession', payload: { id: wind, sessionId: crypto.randomUUID(), amount: 412 } },
  ])
  const phone = await secondDevice(browser, email, 'Pixel 7')
  await phone.page.goto(`/catalog/${wind}`)
  await expect(phone.page.getByTestId('progress-position')).toHaveText('412 of 662 pages')

  // 1.–2. on the train, without a connection: a session of 85 pages and 95 minutes
  await phone.context.setOffline(true)
  await phone.page.getByTestId('progress-card').getByRole('button', { name: 'Log session' }).click()
  const dialog = phone.page.getByRole('dialog', { name: 'Log session – The Name of the Wind' })
  await dialog.getByLabel('Pages read').fill('85')
  await dialog.getByLabel('Duration in minutes (optional)').fill('95')
  await dialog.getByRole('button', { name: 'Save session' }).click()
  await expect(phone.page.getByTestId('progress-percent')).toHaveText('75 %')
  // 3. a book bought at the station, entered by hand (no online lookup offline)
  await phone.page.getByRole('link', { name: 'Catalog' }).first().click()
  await phone.page.getByRole('link', { name: 'Add item' }).first().click()
  await phone.page.getByLabel(/^Title/).fill('The Wise Man’s Fear')
  await phone.page.getByLabel(/^Authors/).and(phone.page.locator('input')).fill('Patrick Rothfuss')
  await phone.page.keyboard.press('Enter')
  await phone.page.getByRole('button', { name: 'Save' }).click()
  await expect(phone.page.getByRole('heading', { name: 'The Wise Man’s Fear' })).toBeVisible()
  await expect(phone.page.getByTestId('offline-banner')).toContainText('2 changes will be synchronised')

  // 4. online again: both changes reach the laptop
  await phone.context.setOffline(false)
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item').filter({ hasText: 'The Wise Man’s Fear' })).toBeVisible({ timeout: 15_000 })
  await page.getByTestId('catalog-item').filter({ hasText: 'The Name of the Wind' }).click()
  await expect(page.getByTestId('progress-position')).toHaveText('497 of 662 pages', { timeout: 15_000 })
  await phone.context.close()
})
