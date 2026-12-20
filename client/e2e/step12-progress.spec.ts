import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// Step 12: UC-15 Track Progress (FR-59 – FR-63, FR-75, FR-76) and the reading reminder (FR-74), scenarios
// trackReadingProgress and logReadingOnTheTrain of the RAD.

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

const theNameOfTheWind = (id: string) => ({
  type: 'AddMediaItem',
  payload: { id, item: { kind: 'BOOK', title: 'The Name of the Wind', authors: ['Patrick Rothfuss'], pageCount: 662, tags: [] } },
})
const session = (id: string, amount: number, durationMinutes: number | null = null) => ({
  type: 'LogSession',
  payload: { id, sessionId: crypto.randomUUID(), amount, durationMinutes },
})

async function pull(request: APIRequestContext) {
  return (await (await request.get('/api/sync/pull?since=0&limit=1000')).json()) as {
    changes: { type: string; id: string; data: Record<string, unknown> }[]
  }
}

test('scenarios trackReadingProgress and logReadingOnTheTrain (UC-15)', async ({ page, context }) => {
  test.setTimeout(90_000)
  await createLoggedInAccount(context)
  const wind = crypto.randomUUID()
  await push(context.request, [theNameOfTheWind(wind), session(wind, 367)])

  // trackReadingProgress 1.–2.: after an evening of reading she logs 45 pages
  await page.goto(`/catalog/${wind}`)
  const card = page.getByTestId('progress-card')
  await expect(card.getByTestId('progress-position')).toHaveText('367 of 662 pages')
  await card.getByRole('button', { name: 'Log session' }).click()
  let dialog = page.getByRole('dialog', { name: 'Log session – The Name of the Wind' })
  await dialog.getByLabel('Pages read').fill('45')
  await expect(dialog.getByTestId('session-preview')).toHaveText('Afterwards: 412 of 662 pages (62 %)')
  await dialog.getByRole('button', { name: 'Save session' }).click()
  await expect(card.getByTestId('progress-position')).toHaveText('412 of 662 pages')
  await expect(card.getByTestId('progress-percent')).toHaveText('62 %')
  await expect(card.getByTestId('progress-remaining')).toContainText('250 pages remaining')
  await expect(page.getByTestId('not-synced')).toBeHidden({ timeout: 10_000 })

  // logReadingOnTheTrain: no connection on the train; 85 pages in 95 minutes
  await context.setOffline(true)
  await expect(page.getByTestId('connection-badge').first()).toHaveText('offline')
  await card.getByRole('button', { name: 'Log session' }).click()
  dialog = page.getByRole('dialog', { name: 'Log session – The Name of the Wind' })
  await dialog.getByLabel('Pages read').fill('85')
  await dialog.getByLabel('Duration in minutes (optional)').fill('95')
  await dialog.getByRole('button', { name: 'Save session' }).click()
  await expect(card.getByTestId('progress-position')).toHaveText('497 of 662 pages')
  await expect(card.getByTestId('progress-percent')).toHaveText('75 %')
  await expect(card.getByTestId('progress-estimate')).toContainText('about 3 hours of reading left')
  // the milestone is shown at once, also offline (FR-75); one change waits
  await expect(page.getByText('You passed 75 % of “The Name of the Wind” (497 of 662 pages).')).toBeVisible()
  await expect(page.getByTestId('offline-banner')).toContainText('1 change will be synchronised')
  await page.screenshot({ path: `e2e/.results/step12-offline-${test.info().project.name}.png`, fullPage: true })

  // back online: the session reaches the server, which records the milestone notification
  await context.setOffline(false)
  await expect(page.getByTestId('not-synced')).toBeHidden({ timeout: 15_000 })
  await expect(async () => {
    const { changes } = await pull(context.request)
    const progress = changes.filter((c) => c.type === 'progress' && c.id === wind).at(-1)!.data
    expect(progress.currentPosition).toBe(497)
    const messages = changes.filter((c) => c.type === 'notification').map((c) => c.data.message)
    expect(messages).toContain('You passed 75 % of “The Name of the Wind” (497 of 662 pages).')
  }).toPass()

  // trackReadingProgress 3.: a week later she finishes the book (more than is left: FR-62) and gives 5 stars
  await card.getByRole('button', { name: 'Log session' }).click()
  dialog = page.getByRole('dialog', { name: 'Log session – The Name of the Wind' })
  await dialog.getByLabel('Pages read').fill('200')
  await expect(dialog.getByTestId('session-capped')).toContainText('Only 165 pages are left.')
  await dialog.getByRole('button', { name: 'Save session' }).click()
  await expect(page.getByText(/You entered 200 pages, but only 165 were left/)).toBeVisible()
  const review = page.getByRole('dialog', { name: 'You completed “The Name of the Wind”' })
  const star = review.getByTestId('review-rating').getByRole('radio', { name: '5' })
  await review.getByTestId('review-rating').locator(`label[for="${await star.getAttribute('id')}"]`).click()
  await review.getByLabel('Review (optional)').fill('A wonderful book.')
  await review.getByRole('button', { name: 'Save' }).click()
  await expect(card.getByTestId('progress-status')).toHaveText('Completed')
  await expect(card.getByTestId('progress-review')).toHaveText('“A wonderful book.”')
  await expect(page.getByTestId('my-rating').getByRole('radio', { name: '5' })).toBeChecked()

  // FR-76: the session history
  await card.getByRole('button', { name: 'History (4 sessions)' }).click()
  await expect(card.getByTestId('session-row')).toHaveCount(4)
  await expect(card.getByTestId('session-row').first()).toContainText('165662')
  await page.screenshot({ path: `e2e/.results/step12-completed-${test.info().project.name}.png`, fullPage: true })

  await expect(async () => {
    const { changes } = await pull(context.request)
    const progress = changes.filter((c) => c.type === 'progress' && c.id === wind).at(-1)!.data
    expect(progress).toMatchObject({ status: 'COMPLETED', currentPosition: 662, review: 'A wonderful book.' })
    expect(changes.filter((c) => c.type === 'mediaItem' && c.id === wind).at(-1)!.data.personalRating).toBe(5)
  }).toPass()
})

test('the reading reminder, the dashboard, the catalog and the statistics (FR-74, FR-61, FR-64)', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000)
  await createLoggedInAccount(context)
  const wind = crypto.randomUUID()
  await setDate(context.request, '2026-11-01')
  await push(context.request, [theNameOfTheWind(wind), session(wind, 100, 120)])
  // a week without a session (reading reminder interval of the policy: 7 days)
  await setDate(context.request, '2026-11-08')

  await page.goto('/')
  const current = page.getByTestId('current-progress-row')
  await expect(current).toHaveCount(1)
  await expect(current).toContainText('The Name of the Wind')
  await expect(current).toContainText('15 %')
  const reminder = page
    .getByTestId('dashboard-notification')
    .filter({ hasText: 'You have not logged a reading session for “The Name of the Wind” since 01.11.2026' })
  await expect(reminder).toContainText('Reading reminder')
  await page.screenshot({ path: `e2e/.results/step12-dashboard-${test.info().project.name}.png`, fullPage: true })
  await reminder.click()
  await expect(page).toHaveURL(new RegExp(`/catalog/${wind}$`))
  await expect(page.getByTestId('progress-position')).toHaveText('100 of 662 pages')

  // the catalog: the item cards show the progress; the filter
  await page.goto('/catalog?progress=IN_PROGRESS')
  await expect(page.getByTestId('catalog-item')).toHaveCount(1)
  await expect(page.getByTestId('progress-badge')).toHaveText('15 % read')

  // FR-64: reading statistics
  await page.goto('/reports/statistics')
  const report = page.getByTestId('report-statistics')
  await report.getByText('All time', { exact: true }).click()
  await expect(report.getByTestId('st-pages')).toContainText('100')
  await expect(report.getByTestId('st-pace')).toContainText('50')
  await expect(report.getByTestId('report-row')).toContainText('The Name of the Wind')
})
