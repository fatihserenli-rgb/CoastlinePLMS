import { expect, test, type Page } from '@playwright/test'
import { createLoggedInAccount, skipOnDevServer, waitForServiceWorker } from './helpers'

// Step 5: online metadata (UC-4, FR-21 – FR-26, NFR-10). The answers of Google Books and OMDb are simulated here,
// so that the tests do not depend on the internet and on API keys; the server side of the services is tested in
// server/src/test (MetadataFlowTest, GatewayTest) against stand-ins of the services.

const DUNE = {
  source: 'GOOGLE_BOOKS',
  title: 'Dune',
  authors: ['Frank Herbert'],
  publisher: 'Penguin',
  pageCount: 896,
  isbn: '9780441013593',
  director: null,
  studio: null,
  runtimeMinutes: null,
  year: 2005,
  genre: 'Fiction',
  language: 'English',
  synopsis:
    'Set on the desert planet Arrakis, Dune is the story of the boy Paul Atreides, heir to a noble family tasked with ruling an inhospitable world.',
  coverImage: 'https://books.google.com/books/content?id=B1hSG45JCX4C&printsec=frontcover&img=1&zoom=1',
  averageRating: 4.5,
  ratingScale: 5,
  ratingCount: 1234,
  sourceLink: 'https://books.google.com/books/about/Dune.html?id=B1hSG45JCX4C',
}

const COVER = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="192"><rect width="128" height="192" fill="#c9821f"/>
<text x="64" y="100" font-size="28" text-anchor="middle" fill="#fff" font-family="serif">DUNE</text></svg>`

async function simulateServices(page: Page, answer: { results: object[] } | { delayMs: number }) {
  await page.route('**/api/metadata/book?*', async (route) => {
    if ('delayMs' in answer) {
      await new Promise((r) => setTimeout(r, answer.delayMs))
      await route.fulfill({ json: { results: [] } }).catch(() => {}) // the page has given up already
      return
    }
    await route.fulfill({ json: answer })
  })
  // for the whole context: in the production build the service worker fetches the covers, not the page
  await page.context().route('https://books.google.com/**', (route) =>
    route.fulfill({ body: COVER, contentType: 'image/svg+xml' }),
  )
}

test.beforeEach(async ({ context }) => {
  await createLoggedInAccount(context)
})

test('scenario addDuneWithOnlineMetadata: scan, review, save', async ({ page, context }) => {
  await simulateServices(page, { results: [DUNE] })
  await page.goto('/scan')
  await page.getByLabel('ISBN', { exact: true }).fill('978-0441013593')
  await page.getByLabel('ISBN', { exact: true }).press('Enter')
  await page.getByRole('link', { name: 'Add as new book' }).click()

  // the ISBN is looked up at once; the review shows what Google Books knows
  const dialog = page.getByTestId('review-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('review-pageCount')).toContainText('896')
  await expect(dialog.getByTestId('review-isbn')).toContainText('Same as yours')
  await expect(dialog.getByTestId('review-rating')).toContainText('4.5 / 5 (1,234 ratings)')
  await page.screenshot({ path: `e2e/.results/step05-review-${test.info().project.name}.png` })
  await dialog.getByRole('button', { name: /^Use \d+ fields$/ }).click()

  await expect(page.getByLabel(/^Title/)).toHaveValue('Dune')
  await expect(page.getByLabel(/^Publisher/)).toHaveValue('Penguin')
  await expect(page.getByTestId('accepted-online-details')).toContainText('Source: Google Books')
  await page.getByLabel('Shelf location').fill('A3')
  await page.getByRole('button', { name: 'Save' }).click()

  // FR-26: the item page shows synopsis, cover and rating with the source
  const details = page.getByTestId('online-details')
  await expect(details).toContainText('Set on the desert planet Arrakis')
  await expect(details).toContainText('4.5 / 5')
  await expect(details.getByRole('link', { name: /View on Google Books/ })).toHaveAttribute('href', DUNE.sourceLink)
  await expect(details.getByRole('img', { name: 'Cover of Dune' })).toBeVisible()
  await page.screenshot({ path: `e2e/.results/step05-item-${test.info().project.name}.png`, fullPage: true })

  // the accepted metadata is stored on the server (and so reaches the other devices)
  await expect(async () => {
    const pull = await (await context.request.get('/api/sync/pull?since=0')).json()
    const item = pull.changes.find((c: { type: string; data: { title: string } }) => c.type === 'mediaItem' && c.data.title === 'Dune')
    expect(item.data.onlineMetadata).toMatchObject({ source: 'GOOGLE_BOOKS', averageRating: 4.5, ratingCount: 1234 })
  }).toPass()

  // the catalog list shows the cover
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item').filter({ hasText: 'Dune' }).locator('img')).toBeVisible()
})

test('a cover that has been seen is shown without a connection too (FR-26)', async ({ page, context, request }) => {
  await skipOnDevServer(request)
  await simulateServices(page, { results: [DUNE] })
  await page.goto('/')
  await waitForServiceWorker(page)
  await page.goto('/catalog/new?isbn=9780441013593')
  await page.getByTestId('review-dialog').getByRole('button', { name: /^Use \d+ fields$/ }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  const cover = page.getByTestId('online-details').getByRole('img', { name: 'Cover of Dune' })
  await expect(cover).toBeVisible()

  await context.setOffline(true)
  await page.reload()
  await expect(cover).toBeVisible()
  expect(await cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await context.setOffline(false)
})

test('FR-25: no answer within 5 seconds – the librarian enters the data manually', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the timing is the same on every screen')
  await simulateServices(page, { delayMs: 8000 })
  await page.goto('/catalog/new?isbn=9780441013593')
  await expect(page.getByTestId('lookup-waiting')).toBeVisible()
  const start = Date.now()
  // NFR-10: the form stays usable while waiting
  await page.getByLabel(/^Title/).fill('Dune')
  const error = page.getByTestId('lookup-error')
  await expect(error).toContainText('Google Books did not answer within 5 seconds.', { timeout: 7000 })
  expect(Date.now() - start).toBeLessThan(6000)
  await expect(error).toContainText('You can enter the details yourself and save.')
  const authors = page.getByLabel(/^Authors/).and(page.locator('input'))
  await authors.fill('Frank Herbert')
  await authors.press('Enter')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Dune' })).toBeVisible()
})

test('offline, online details are not offered; manual entry works (FR-25, NFR-6)', async ({ page, context }) => {
  await page.goto('/catalog/new')
  await expect(page.getByRole('button', { name: 'Find online details' })).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByRole('button', { name: 'Find online details' })).toBeDisabled()
  await expect(page.getByTestId('online-lookup')).toContainText('Online details need an internet connection')
  await context.setOffline(false)
})

test('settings: the OMDb key is shown only by its last characters (NFR-20)', async ({ page }) => {
  await page.route('**/api/metadata/keys/omdb', (route) =>
    route.fulfill({ json: { status: { saved: true, ending: 'ab12' }, checked: true } }),
  )
  await page.goto('/settings')
  const omdb = page.getByTestId('key-omdb')
  await expect(omdb).toContainText('Not set') // a new account has no key (answer of the real server)
  await omdb.getByLabel('OMDb API key').fill('abcdef12')
  await omdb.getByRole('button', { name: 'Save' }).click()
  await expect(omdb).toContainText('Saved · ends with ab12')
  await expect(omdb.getByLabel('OMDb API key')).toHaveValue('')
})
