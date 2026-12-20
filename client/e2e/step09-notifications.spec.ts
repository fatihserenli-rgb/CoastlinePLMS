import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// Step 9: UC-16 Monitor Loans and Holds (FR-39, FR-47, FR-49 – FR-54) with the developer clock, following the RAD
// scenario lateReturnWithFine (steps 1, 2 and 4).

const headers = { 'X-PLMS-Client': 'e2e' }
const MAILPIT = 'http://localhost:8025'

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

/** Dune with 2 copies (low-stock threshold 1); Mehmet borrows copy 1 on 1 November. */
async function library(request: APIRequestContext) {
  const ids = {
    dune: crypto.randomUUID(),
    dune1: crypto.randomUUID(),
    dune2: crypto.randomUUID(),
    mehmet: crypto.randomUUID(),
    zeynep: crypto.randomUUID(),
    loan: crypto.randomUUID(),
    mehmetsMail: `mehmet-${crypto.randomUUID().slice(0, 8)}@example.com`,
  }
  await setDate(request, '2026-11-01')
  await push(request, [
    {
      type: 'AddMediaItem',
      payload: {
        id: ids.dune,
        item: { kind: 'BOOK', title: 'Dune', authors: ['Frank Herbert'], tags: [], lowStockThreshold: 1 },
        firstCopy: { id: ids.dune1, shelfLocation: 'A3', condition: 'GOOD' },
      },
    },
  ])
  await push(request, [
    { type: 'AddCopy', payload: { id: ids.dune2, mediaItemId: ids.dune, shelfLocation: 'A3', condition: 'GOOD' } },
    { type: 'AddPatron', payload: { id: ids.mehmet, name: 'Mehmet Kaya', email: ids.mehmetsMail } },
    { type: 'AddPatron', payload: { id: ids.zeynep, name: 'Zeynep Ak', email: 'zeynep@example.com' } },
    { type: 'LendCopy', payload: { id: ids.loan, copyId: ids.dune1, patronId: ids.mehmet } },
  ])
  return ids
}

async function goToDate(page: Page, date: string) {
  await page.goto('/settings')
  const tools = page.getByTestId('dev-tools-card')
  await tools.getByLabel('Go to date').fill(date)
  await tools.getByRole('button', { name: 'Set date' }).click()
  await expect(page.getByTestId('dev-clock-banner')).toContainText(date.split('-').reverse().join('.'))
}

async function mailsTo(request: APIRequestContext, address: string) {
  const search = await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`)
  return ((await search.json()) as { messages: { Subject: string }[] }).messages ?? []
}

test('scenario lateReturnWithFine: due soon, overdue, reservation ready – in the app and by e-mail (UC-16)', async ({ page, context }) => {
  test.setTimeout(90_000) // four dates and three e-mails
  await createLoggedInAccount(context)
  const ids = await library(context.request)

  // FR-54: e-mail reminders to the patrons are turned on in the settings
  await page.goto('/settings')
  const card = page.getByTestId('notifications-card')
  await card.locator('label', { hasText: 'E-mail reminders to patrons' }).first().click()
  await expect(card.getByRole('switch', { name: /E-mail reminders to patrons/ })).toBeChecked()

  // step 1: on 13 November the check shows that Mehmet's loan of Dune is due in two days
  await goToDate(page, '2026-11-13')
  const bell = page.getByTestId('notification-bell')
  await expect(bell).toHaveAccessibleName('Notifications (1 unread)')
  await bell.click()
  const row = page.getByTestId('notification-row').first()
  await expect(row).toContainText('Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).')
  await expect(row.getByTestId('email-note')).toHaveText(`Reminder e-mailed to ${ids.mehmetsMail}`)
  await page.screenshot({ path: `e2e/.results/step09-panel-${test.info().project.name}.png`, fullPage: true })
  await expect
    .poll(async () => (await mailsTo(context.request, ids.mehmetsMail)).map((m) => m.Subject))
    .toEqual(['Reminder: “Dune” is due on 15.11.2026'])

  // the notification leads to the patron and is read
  await row.click()
  await expect(page).toHaveURL(new RegExp(`/patrons/${ids.mehmet}$`))
  await expect(bell).toHaveAccessibleName('Notifications')

  // step 2: on 16 November an overdue notification
  await goToDate(page, '2026-11-16')
  await expect(bell).toHaveAccessibleName('Notifications (1 unread)')
  await bell.click()
  await expect(page.getByTestId('notification-row').first()).toContainText('Dune (copy 1) lent to Mehmet Kaya is 1 day overdue')
  await expect
    .poll(async () => (await mailsTo(context.request, ids.mehmetsMail)).map((m) => m.Subject))
    .toContain('“Dune” is overdue')
  await page.keyboard.press('Escape')

  // step 4: Zeynep waits for Dune; the return of copy 1 makes her reservation ready
  await push(context.request, [
    { type: 'LendCopy', payload: { id: crypto.randomUUID(), copyId: ids.dune2, patronId: ids.zeynep } },
  ])
  const ali = crypto.randomUUID()
  await push(context.request, [
    { type: 'AddPatron', payload: { id: ali, name: 'Ali Demir', email: 'ali@example.com' } },
    { type: 'ReserveMediaItem', payload: { id: crypto.randomUUID(), mediaItemId: ids.dune, patronId: ali } },
  ])
  await goToDate(page, '2026-11-19')
  await page.goto(`/patrons/${ids.mehmet}`)
  await page.getByTestId('loan-row').filter({ hasText: 'Dune' }).getByRole('button', { name: 'Return' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Record return' }).click()
  await bell.click()
  const rows = page.getByTestId('notification-row')
  await expect(rows.filter({ hasText: 'Dune (copy 1) is held for Ali Demir until 22.11.2026.' })).toHaveCount(1)
  // FR-47: lending copy 2 to Zeynep left no available copy (threshold 1)
  await expect(rows.filter({ hasText: 'Low stock: “Dune” has 0 available copies (threshold 1).' })).toHaveCount(1)
  await expect
    .poll(async () => (await mailsTo(context.request, 'ali@example.com')).map((m) => m.Subject))
    .toContain('“Dune” is ready for you')
  await page.screenshot({ path: `e2e/.results/step09-ready-${test.info().project.name}.png`, fullPage: true })

  await page.getByRole('button', { name: 'Mark all as read' }).click()
  await expect(bell).toHaveAccessibleName('Notifications')
})

test('Run checks now runs the hourly check at once and tells the result (UC-16)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  await library(context.request)
  await page.goto('/settings')
  const tools = page.getByTestId('dev-tools-card')
  await tools.getByRole('button', { name: 'Run checks now' }).click()
  await expect(page.getByText('Nothing new to notify.')).toBeVisible()
  // the clock moves: the checks run at once (also before every synchronisation)
  await tools.getByLabel('Go to date').fill('2026-11-13')
  await tools.getByRole('button', { name: 'Set date' }).click()
  await expect(page.getByTestId('notification-bell')).toHaveAccessibleName('Notifications (1 unread)')
  await tools.getByRole('button', { name: 'Run checks now' }).click()
  await expect(page.getByText('Nothing new to notify.').last()).toBeVisible()
})

test('a push message reaches the service worker of PLMS (FR-53)', async ({ page, context, browserName }, info) => {
  test.skip(info.project.name !== 'desktop' || browserName !== 'chromium', 'uses the Chrome DevTools protocol once')
  await createLoggedInAccount(context)
  await context.grantPermissions(['notifications'], { origin: 'http://localhost:5173' })
  await page.goto('/settings')
  // the open app listens to its service worker
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    const w = window as unknown as { pushes: unknown[] }
    w.pushes = []
    navigator.serviceWorker.addEventListener('message', (e) => w.pushes.push(e.data))
  })

  // the push service delivers a message to the service worker of PLMS
  const cdp = await context.newCDPSession(page)
  const registrations: { registrationId: string; scopeURL: string }[] = []
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e: { registrations: { registrationId: string; scopeURL: string }[] }) =>
    registrations.push(...e.registrations),
  )
  await cdp.send('ServiceWorker.enable')
  await expect.poll(() => registrations.length).toBeGreaterThan(0)
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: 'http://localhost:5173',
    registrationId: registrations[0].registrationId,
    data: JSON.stringify({
      title: 'Overdue',
      body: 'Dune (copy 1) lent to Mehmet Kaya is 1 day overdue (due 15.11.2026).',
      url: '/loans',
      tag: 'OVERDUE:x',
    }),
  })
  // public/push-handler.js handled it (headless Chromium does not show notifications of the device itself)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pushes: unknown[] }).pushes))
    .toEqual([{ type: 'plms-push', title: 'Overdue', body: 'Dune (copy 1) lent to Mehmet Kaya is 1 day overdue (due 15.11.2026).' }])
})
