import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createLoggedInAccount, linkFromMail } from './helpers'

// The screenshots of the user manual (docs/USER_MANUAL.md, step 16). Optional, because it overwrites docs/manual:
//   PLMS_MANUAL=1 pnpm e2e manual --project desktop   (and --project phone for the phone pictures)

const headers = { 'X-PLMS-Client': 'e2e' }
const dir = '../docs/manual'

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: { commands: commands.map((c) => ({ id: crypto.randomUUID(), ...c })) },
  })
  const { results } = (await res.json()) as { results: { status: string; message?: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

const ids = {
  dune: crypto.randomUUID(),
  dune1: crypto.randomUUID(),
  dune2: crypto.randomUUID(),
  wind: crypto.randomUUID(),
  wind1: crypto.randomUUID(),
  neuro: crypto.randomUUID(),
  neuro1: crypto.randomUUID(),
  inter: crypto.randomUUID(),
  inter1: crypto.randomUUID(),
  hobbit: crypto.randomUUID(),
  hobbit1: crypto.randomUUID(),
  mehmet: crypto.randomUUID(),
  zeynep: crypto.randomUUID(),
  elif: crypto.randomUUID(),
  can: crypto.randomUUID(),
  list: crypto.randomUUID(),
}
const mehmetEmail = `mehmet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}@example.com`

async function library(request: APIRequestContext) {
  const book = (id: string, copy: string, title: string, author: string, extra: object, shelf: string) => ({
    type: 'AddMediaItem',
    payload: {
      id,
      item: { kind: 'BOOK', title, authors: [author], tags: [], genre: 'Science fiction', ...extra },
      firstCopy: { id: copy, shelfLocation: shelf, condition: 'GOOD', acquisitionDate: '2026-01-15' },
    },
  })
  await push(request, [
    book(ids.dune, ids.dune1, 'Dune', 'Frank Herbert', { isbn: '9780441172719', year: 1965, pageCount: 412, lowStockThreshold: 1, tags: ['sci-fi', 'classic'] }, 'A3'),
    { type: 'AddCopy', payload: { id: ids.dune2, mediaItemId: ids.dune, shelfLocation: 'A3', condition: 'WORN', acquisitionDate: null } },
    book(ids.wind, ids.wind1, 'The Name of the Wind', 'Patrick Rothfuss', { genre: 'Fantasy', pageCount: 662, year: 2007 }, 'B1'),
    book(ids.neuro, ids.neuro1, 'Neuromancer', 'William Gibson', { year: 1984, tags: ['cyberpunk'] }, 'A4'),
    book(ids.hobbit, ids.hobbit1, 'The Hobbit', 'J. R. R. Tolkien', { genre: 'Fantasy', year: 1937 }, 'B2'),
    {
      type: 'AddMediaItem',
      payload: {
        id: ids.inter,
        item: { kind: 'DVD', title: 'Interstellar', director: 'Christopher Nolan', runtimeMinutes: 169, genre: 'Science fiction', year: 2014, tags: [] },
        firstCopy: { id: ids.inter1, shelfLocation: 'D1', condition: 'NEW', acquisitionDate: null },
      },
    },
    { type: 'AddPatron', payload: { id: ids.mehmet, name: 'Mehmet Kaya', email: mehmetEmail, phone: '0532 111 22 33' } },
    { type: 'AddPatron', payload: { id: ids.zeynep, name: 'Zeynep Ak', email: 'zeynep@example.com' } },
    { type: 'AddPatron', payload: { id: ids.elif, name: 'Elif Şahin', phone: '0533 444 55 66' } },
    { type: 'AddPatron', payload: { id: ids.can, name: 'Can Demir', email: 'can@example.com' } },
    { type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.dune1, patronId: ids.mehmet } },
    { type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.inter1, patronId: ids.elif } },
    { type: 'ReserveMediaItem', payload: { id: crypto.randomUUID(), mediaItemId: ids.inter, patronId: ids.zeynep } },
    { type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.hobbit1, patronId: ids.can } },
  ])
  const lost = crypto.randomUUID()
  await push(request, [
    { type: 'LendCopy', payload: { id: lost, copyId: ids.neuro1, patronId: ids.can } },
  ])
  await push(request, [
    { type: 'ReturnCopy', payload: { id: lost, lost: true, fine: { id: crypto.randomUUID(), patronId: ids.can, kind: 'REPLACEMENT', amount: 25 } } },
    { type: 'LogSession', payload: { id: ids.wind, sessionId: crypto.randomUUID(), amount: 367, durationMinutes: 400 } },
    { type: 'LogSession', payload: { id: ids.wind, sessionId: crypto.randomUUID(), amount: 45, durationMinutes: 50 } },
    { type: 'CreateList', payload: { id: ids.list, name: 'Sci-Fi Weekend' } },
    { type: 'AddToList', payload: { id: ids.list, mediaItemIds: [ids.dune, ids.neuro, ids.inter] } },
    { type: 'UpdateMediaItem', payload: { id: ids.dune, changes: { personalRating: 5 } } },
  ])
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${dir}/${name}-${test.info().project.name}.png`, fullPage: false })

test('screenshots of the user manual', async ({ page, context, browser }) => {
  test.skip(!process.env.PLMS_MANUAL, 'set PLMS_MANUAL=1 to make the screenshots of docs/USER_MANUAL.md')
  test.setTimeout(180_000)
  await page.goto('/login')
  await shot(page, '01-login')
  await createLoggedInAccount(context)
  await library(context.request)

  await page.goto('/')
  await expect(page.getByTestId('count-books')).toHaveText(/4/)
  await page.waitForTimeout(500)
  await shot(page, '02-dashboard')
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item')).toHaveCount(5)
  await shot(page, '03-catalog')
  await page.goto('/catalog/new')
  await page.getByLabel(/^Title/).fill('Dune Messiah')
  await shot(page, '04-add-item')
  await page.goto(`/catalog/${ids.dune}`)
  await expect(page.getByTestId('copy-row')).toHaveCount(2)
  await shot(page, '05-item')
  await page.getByRole('button', { name: 'Lend copy 2' }).click()
  await page.getByRole('dialog').getByLabel('Patron').click()
  await page.getByRole('option', { name: 'Zeynep Ak' }).click()
  await expect(page.getByRole('dialog').getByTestId('lend-checks')).toBeVisible()
  await shot(page, '06-lend')
  await page.keyboard.press('Escape')
  await page.goto('/loans')
  await shot(page, '07-loans')
  await page.goto('/reservations')
  await shot(page, '08-reservations')
  await page.goto('/fines')
  await shot(page, '09-fines')
  await page.goto(`/patrons/${ids.mehmet}`)
  await shot(page, '10-patron')
  await page.goto(`/catalog/${ids.wind}`)
  await page.getByTestId('progress-card').scrollIntoViewIfNeeded()
  await shot(page, '11-progress')
  await page.getByTestId('progress-card').getByRole('button', { name: 'Log session' }).click()
  await page.getByRole('dialog').getByLabel('Pages read').fill('85')
  await shot(page, '12-log-session')
  await page.keyboard.press('Escape')
  await page.goto(`/lists/${ids.list}`)
  await shot(page, '13-list')
  await page.goto('/reports/inventory')
  await shot(page, '14-reports')
  await page.goto('/settings')
  await shot(page, '15-settings')

  // the patron of self-service
  expect((await context.request.put('/api/self-service', { headers, data: { enabled: true } })).status()).toBe(200)
  expect((await context.request.post(`/api/self-service/patrons/${ids.mehmet}/invite`, { headers })).status()).toBe(200)
  const link = new URL(await linkFromMail(context.request, mehmetEmail, '/accept-invitation'))
  const patron = await browser.newContext({ ...test.info().project.use })
  const p = await patron.newPage()
  await p.goto(link.pathname + link.search)
  await p.getByLabel(/^Password/).fill('mehmet-pass-1')
  await p.getByLabel(/^Repeat password/).fill('mehmet-pass-1')
  await p.getByRole('button', { name: 'Create my login' }).click()
  await expect(p.getByTestId('my-loan')).toHaveCount(1)
  await shot(p, '16-patron-account')
  await patron.close()
})
