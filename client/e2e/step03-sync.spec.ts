import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createLoggedInAccount, PASSWORD } from './helpers'

// Step 3: synchronisation engine and catalog basics (FR-9 – FR-12, FR-15, FR-66, FR-78 – FR-80, UC-23)

/** Logs a second browser context ("another device") into the same account. */
async function loginDevice(context: BrowserContext, email: string) {
  const r = await context.request.post('/api/auth/login', {
    data: { email, password: PASSWORD, deviceName: 'Second device', platform: 'Test' },
    headers: { 'X-PLMS-Client': 'e2e' },
  })
  expect(r.status()).toBe(200)
}

async function addBook(page: Page, title: string, author: string, shelf: string) {
  await page.goto('/catalog/new')
  await page.getByLabel(/^Title/).fill(title)
  // the label belongs to the pill container and to the input of the tags field
  const authors = page.getByLabel(/^Authors/).and(page.locator('input'))
  await authors.fill(author)
  await authors.press('Enter')
  await page.getByLabel('Shelf location').fill(shelf)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

test('UC-3: a book with its first copy is added and shown in the catalog', async ({ page, context }) => {
  await createLoggedInAccount(context)
  await addBook(page, 'Dune', 'Frank Herbert', 'A3')
  const copies = page.getByTestId('copies-table')
  await expect(copies.getByText('A3')).toBeVisible()
  await expect(copies.getByText('Available')).toBeVisible()
  // the change reaches the server
  await expect(page.getByTestId('not-synced')).toBeHidden()

  await page.getByRole('button', { name: 'Add copy' }).click()
  await page.getByRole('dialog').getByLabel('Shelf location').fill('A4')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(copies.getByText('A4')).toBeVisible()

  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item').filter({ hasText: 'Dune' })).toContainText('2 copies')
  await page.screenshot({ path: `e2e/.results/step03-catalog-${test.info().project.name}.png` })
})

test('FR-78: a change on one device appears on the other within 10 seconds', async ({ page, context, browser }) => {
  const email = await createLoggedInAccount(context)
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  await loginDevice(other, email)
  const phone = await other.newPage()
  await phone.goto('/catalog')
  await expect(phone.getByTestId('catalog-empty')).toBeVisible()

  await addBook(page, 'Neuromancer', 'William Gibson', 'B1')
  // no reload on the other device: the live update brings the book
  await expect(phone.getByTestId('catalog-item').filter({ hasText: 'Neuromancer' })).toBeVisible({ timeout: 10_000 })

  // and back: the other device changes the title
  await phone.getByTestId('catalog-item').filter({ hasText: 'Neuromancer' }).click()
  await phone.getByRole('link', { name: 'Edit' }).click()
  await phone.getByLabel(/^Title/).fill('Neuromancer (Sprawl 1)')
  await phone.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Neuromancer (Sprawl 1)' })).toBeVisible({ timeout: 10_000 })
  await other.close()
})

test('FR-79/80: changes made offline are kept and sent when the connection returns', async ({
  page,
  context,
  browser,
}) => {
  const email = await createLoggedInAccount(context)
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  await loginDevice(other, email)
  const laptop = await other.newPage()
  await laptop.goto('/catalog')
  await expect(laptop.getByTestId('catalog-empty')).toBeVisible()

  await page.goto('/catalog')
  await context.setOffline(true)
  await expect(page.getByTestId('connection-badge').first()).toHaveText('offline')

  // add a DVD while offline (Figure 3.19: offline banner with the number of waiting changes)
  await page.getByRole('link', { name: 'Add item' }).first().click()
  await page.locator('label').filter({ hasText: /^DVD$/ }).click()
  await page.getByLabel(/^Title/).fill('Interstellar')
  await page.getByLabel('Director').fill('Christopher Nolan')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Interstellar' })).toBeVisible()
  await expect(page.getByTestId('offline-banner')).toContainText('1 change will be synchronised')
  await expect(page.getByTestId('not-synced')).toBeVisible()
  await page.screenshot({ path: `e2e/.results/step03-offline-${test.info().project.name}.png` })

  // the other device does not have it yet
  await laptop.waitForTimeout(2000)
  await expect(laptop.getByTestId('catalog-empty')).toBeVisible()

  await context.setOffline(false)
  await expect(page.getByTestId('offline-banner')).toBeHidden()
  await expect(page.getByTestId('not-synced')).toBeHidden({ timeout: 10_000 })
  await expect(laptop.getByTestId('catalog-item').filter({ hasText: 'Interstellar' })).toBeVisible({ timeout: 10_000 })
  await other.close()
})

test('FR-72: logging out removes the library from the device', async ({ page, context }) => {
  await createLoggedInAccount(context)
  await addBook(page, 'Dune', 'Frank Herbert', 'A3')
  await expect(page.getByTestId('not-synced')).toBeHidden()
  const countItems = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const req = indexedDB.open('plms')
          req.onsuccess = () => {
            const tx = req.result.transaction('items', 'readonly')
            const c = tx.objectStore('items').count()
            c.onsuccess = () => {
              resolve(c.result)
              req.result.close()
            }
          }
        }),
    )
  expect(await countItems()).toBe(1)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(await countItems()).toBe(0)
})
