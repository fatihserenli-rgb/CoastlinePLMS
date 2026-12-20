import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount, linkFromMail } from './helpers'

// Step 15: patron self-service (FR-8, UC-20, UC-10 and UC-11 by a patron, NFR-33). Ayşe invites Mehmet; Mehmet uses
// his own login on his phone.

const headers = { 'X-PLMS-Client': 'e2e' }

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: { commands: commands.map((c) => ({ id: crypto.randomUUID(), ...c })) },
  })
  const { results } = (await res.json()) as { results: { status: string; message?: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

async function library(request: APIRequestContext) {
  const ids = {
    dune: crypto.randomUUID(),
    dune1: crypto.randomUUID(),
    inter: crypto.randomUUID(),
    inter1: crypto.randomUUID(),
    mehmet: crypto.randomUUID(),
    elif: crypto.randomUUID(),
    email: `mehmet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}@example.com`,
  }
  const book = (id: string, title: string, copy: string, kind = 'BOOK') => ({
    type: 'AddMediaItem',
    payload: {
      id,
      item: kind === 'BOOK' ? { kind, title, authors: ['X'], tags: [] } : { kind, title, director: 'Christopher Nolan', tags: [] },
      firstCopy: { id: copy, shelfLocation: 'A1', condition: 'GOOD', acquisitionDate: null },
    },
  })
  await push(request, [
    book(ids.dune, 'Dune', ids.dune1),
    book(ids.inter, 'Interstellar', ids.inter1, 'DVD'),
    { type: 'AddPatron', payload: { id: ids.mehmet, name: 'Mehmet Kaya', email: ids.email } },
    { type: 'AddPatron', payload: { id: ids.elif, name: 'Elif Şahin', phone: '0533 444 55 66' } },
    { type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.dune1, patronId: ids.mehmet } },
    { type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.inter1, patronId: ids.elif } },
  ])
  return ids
}

test('Ayşe invites Mehmet; he renews and reserves from his phone (FR-8, UC-20, UC-10, UC-11)', async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(90_000)
  await createLoggedInAccount(context)
  const ids = await library(context.request)

  // the librarian turns self-service on and invites Mehmet
  await page.goto('/settings')
  await page.getByTestId('self-service-card').locator('label', { hasText: 'Patrons can log in' }).first().click()
  await expect(page.getByRole('switch', { name: /Patrons can log in/ })).toBeChecked()
  await page.goto(`/patrons/${ids.mehmet}`)
  const loginCard = page.getByTestId('patron-login')
  await loginCard.getByRole('button', { name: 'Invite' }).click()
  await expect(loginCard.getByTestId('patron-login-state')).toContainText(`Invitation sent to ${ids.email}`)

  // Mehmet opens the link of the e-mail on his phone and chooses a password
  const link = await linkFromMail(context.request, ids.email, '/accept-invitation')
  const phone = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 412, height: 915 } })
  const mehmet = await phone.newPage()
  await mehmet.goto(new URL(link).pathname + new URL(link).search)
  await expect(mehmet.getByText(/Welcome,/)).toContainText('Mehmet Kaya')
  await mehmet.getByLabel(/^Password/).fill('mehmet-pass-1')
  await mehmet.getByLabel(/^Repeat password/).fill('mehmet-pass-1')
  await mehmet.getByRole('button', { name: 'Create my login' }).click()
  await expect(mehmet).toHaveURL(/\/my$/)

  // UC-20: his loan only
  const loans = mehmet.getByTestId('my-loan')
  await expect(loans).toHaveCount(1)
  await expect(loans).toContainText('Dune')
  await expect(mehmet.getByText('Elif')).toHaveCount(0)
  await mehmet.screenshot({ path: `e2e/.results/step15-my-account-${test.info().project.name}.png`, fullPage: true })

  // UC-10: he renews Dune
  await loans.getByRole('button', { name: 'Renew' }).click()
  await expect(mehmet.getByText(/“Dune” is now due on/)).toBeVisible()
  await expect(loans).toContainText('renewed 1 of 2 times')

  // UC-11: Interstellar is on loan to Elif – he reserves it
  await mehmet.getByRole('link', { name: 'Catalog', exact: true }).click()
  await mehmet.getByLabel('Search the catalog').fill('inter')
  await mehmet.getByTestId('patron-item').filter({ hasText: 'Interstellar' }).click()
  await expect(mehmet.getByTestId('patron-copy')).toHaveText('Copy 1: On loan')
  await mehmet.getByRole('button', { name: 'Reserve' }).click()
  await expect(mehmet.getByTestId('patron-my-reservation')).toContainText('number 1 in the queue')
  await mehmet.screenshot({ path: `e2e/.results/step15-reserve-${test.info().project.name}.png`, fullPage: true })

  // NFR-33: his session cannot read the library
  expect((await phone.request.get('/api/sync/pull?since=0')).status()).toBe(403)
  expect((await phone.request.get('/api/data/backup')).status()).toBe(403)

  // the librarian sees the reservation and the renewal on her devices
  await page.goto(`/catalog/${ids.inter}`)
  await expect(page.getByTestId('item-reservations')).toContainText('Mehmet Kaya', { timeout: 15_000 })
  await page.goto(`/catalog/${ids.dune}`)
  await expect(page.getByTestId('item-loans')).toContainText('renewed 1 of 2', { timeout: 15_000 })
  await phone.close()
})

test('turning self-service off logs the patrons out (FR-8)', async ({ page, context, browser }) => {
  test.setTimeout(60_000)
  await createLoggedInAccount(context)
  const ids = await library(context.request)
  expect((await context.request.put('/api/self-service', { headers, data: { enabled: true } })).status()).toBe(200)
  expect((await context.request.post(`/api/self-service/patrons/${ids.mehmet}/invite`, { headers })).status()).toBe(200)
  const token = new URL(await linkFromMail(context.request, ids.email, '/accept-invitation')).searchParams.get('token')
  const phone = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  expect(
    (await phone.request.post('/api/auth/accept-invitation', { headers, data: { token, password: 'mehmet-pass-1' } })).status(),
  ).toBe(200)
  const mehmet = await phone.newPage()
  await mehmet.goto('/')
  await expect(mehmet).toHaveURL(/\/my$/)
  await expect(mehmet.getByTestId('my-loan')).toHaveCount(1)

  await page.goto('/settings')
  await page.getByTestId('self-service-card').locator('label', { hasText: 'Patrons can log in' }).first().click()
  await expect(page.getByRole('switch', { name: /Patrons can log in/ })).not.toBeChecked()

  await mehmet.reload()
  await expect(mehmet.getByRole('heading', { name: 'Log in' })).toBeVisible()
  await phone.close()
})
