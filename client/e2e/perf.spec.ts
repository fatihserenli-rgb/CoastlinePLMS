import { writeFileSync } from 'node:fs'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount, PASSWORD } from './helpers'

// NFR-8: search results within 1 second for a library of up to 10,000 copies.
// NFR-9: ready for use within 5 seconds after start.
// Optional (it builds a library of 5,000 items with 10,000 copies, which takes a few minutes):
//   PLMS_PERF=1 pnpm e2e perf --project desktop
// or with an existing large account: PLMS_PERF_EMAIL=perf@example.com (pnpm demo --bulk 5000)
// The measurements are written to e2e/.results/perf.json.

const ITEMS = 5000
const headers = { 'X-PLMS-Client': 'e2e' }

const genres = ['Science fiction', 'Fantasy', 'History', 'Crime', 'Poetry', 'Biography', 'Travel', 'Cooking']

/** 5,000 items with two copies each: 10,000 commands in batches. */
async function bigLibrary(request: APIRequestContext) {
  let batch: object[] = []
  const send = async () => {
    const res = await request.post('/api/sync/push', { headers, data: { commands: batch }, timeout: 300_000 })
    expect(res.status(), await res.text()).toBe(200)
    const { results } = (await res.json()) as { results: { status: string }[] }
    expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
    batch = []
  }
  for (let i = 0; i < ITEMS; i++) {
    const id = crypto.randomUUID()
    const book = i % 5 !== 0
    batch.push({
      id: crypto.randomUUID(),
      type: 'AddMediaItem',
      payload: {
        id,
        item: book
          ? { kind: 'BOOK', title: `Book ${i} of batch-${i % 50}`, authors: [`Author ${i % 400}`], genre: genres[i % 8], tags: [`batch-${i % 50}`] }
          : { kind: 'DVD', title: `Film ${i}`, director: `Director ${i % 300}`, genre: genres[i % 8], tags: [] },
        firstCopy: { id: crypto.randomUUID(), shelfLocation: `S${i % 90}`, condition: 'GOOD', acquisitionDate: null },
      },
    })
    batch.push({
      id: crypto.randomUUID(),
      type: 'AddCopy',
      payload: { id: crypto.randomUUID(), mediaItemId: id, shelfLocation: `S${i % 90}`, condition: 'WORN', acquisitionDate: null },
    })
    if (batch.length >= 500) await send() // the server takes at most 500 commands per request
  }
  if (batch.length) await send()
}

test('NFR-8, NFR-9: a library with 10,000 copies', async ({ page, context }) => {
  test.skip(!process.env.PLMS_PERF && !process.env.PLMS_PERF_EMAIL, 'set PLMS_PERF=1 (or PLMS_PERF_EMAIL)')
  test.setTimeout(900_000)
  const results: Record<string, number | string> = {}
  let expected: number
  if (process.env.PLMS_PERF_EMAIL) {
    const login = await context.request.post('/api/auth/login', {
      data: { email: process.env.PLMS_PERF_EMAIL, password: PASSWORD },
      headers,
    })
    expect(login.status()).toBe(200)
    expected = 5010
  } else {
    await createLoggedInAccount(context)
    const t = Date.now()
    await bigLibrary(context.request)
    results.createLibrarySeconds = Math.round((Date.now() - t) / 1000)
    expected = ITEMS
  }

  // the first download of the library to a new device (UC-23)
  let start = Date.now()
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-count')).toHaveText(`${expected} items`, { timeout: 600_000 })
  results.firstDownloadSeconds = Math.round((Date.now() - start) / 100) / 10

  // NFR-8: search (the local copy, also offline)
  const search = page.getByLabel('Search the catalog')
  const times: number[] = []
  for (const query of ['Author 17', 'herbert', 'batch-3', 'film 49', 'fantasy']) {
    const t0 = Date.now()
    await search.fill(query)
    await expect(page.getByTestId('catalog-count')).toHaveText(new RegExp(` of ${expected} items$`))
    const ms = Date.now() - t0
    times.push(ms)
    results[`search "${query}" ms`] = ms
    expect(ms, `search "${query}"`).toBeLessThan(1000)
    await search.fill('')
    await expect(page.getByTestId('catalog-count')).toHaveText(`${expected} items`)
  }
  results.searchMaxMs = Math.max(...times)

  // NFR-9: ready for use after a start (the library is on the device)
  start = Date.now()
  await page.goto('/')
  await expect(page.getByTestId('count-books')).not.toHaveText(/^–/, { timeout: 10_000 })
  results.startToDashboardMs = Date.now() - start
  expect(results.startToDashboardMs).toBeLessThan(5000)
  start = Date.now()
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-count')).toHaveText(`${expected} items`)
  results.startToCatalogMs = Date.now() - start
  expect(results.startToCatalogMs).toBeLessThan(5000)

  results.copies = expected * 2
  console.log(JSON.stringify(results, null, 2))
  writeFileSync('e2e/.results/perf.json', JSON.stringify({ at: new Date().toISOString(), ...results }, null, 2))
})
