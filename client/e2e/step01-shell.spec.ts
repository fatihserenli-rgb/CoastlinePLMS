import { expect, test } from '@playwright/test'
import { createLoggedInAccount, skipOnDevServer, waitForServiceWorker } from './helpers'

// Step 1: application shell, health check and PWA basics (logged in since step 2).

test.beforeEach(async ({ context }) => {
  await createLoggedInAccount(context)
})

test('dashboard shows that server and database are running', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Server running')).toBeVisible()
  await expect(page.getByText('Database connected')).toBeVisible()
  await page.screenshot({ path: `e2e/.results/dashboard-${test.info().project.name}.png`, fullPage: true })
})

test('navigation matches the screen size (NFR-3, NFR-30)', async ({ page }, info) => {
  await page.goto('/')
  if (info.project.name === 'desktop') {
    const menu = page.getByTestId('side-menu')
    await expect(menu).toBeVisible()
    await menu.getByText('Lists').click()
    await expect(page).toHaveURL(/\/lists$/)
    await expect(page.getByTestId('no-lists')).toBeVisible()
  } else {
    const bar = page.getByTestId('bottom-bar')
    await expect(bar).toBeVisible()
    await page.getByLabel('More').click()
    await page.getByRole('link', { name: 'Reports' }).click()
    await expect(page).toHaveURL(/\/reports$/)
    await expect(page.getByTestId('report-inventory')).toBeVisible()
  }
})

test('the web app manifest and the service worker are present (NFR-24, scenario registerAndInstall step 3)', async ({ page, request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  expect(manifest.name).toBe('PLMS – Personal Library')
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons.length).toBeGreaterThan(0)

  await page.goto('/')
  const registered = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    return reg.active !== null
  })
  expect(registered).toBe(true)
})

test('the offline badge reacts to the connection', async ({ page, context }) => {
  await page.goto('/')
  const badge = page.getByTestId('connection-badge').first()
  await expect(badge).toHaveText('online')
  await context.setOffline(true)
  await expect(badge).toHaveText('offline')
  await context.setOffline(false)
  await expect(badge).toHaveText('online')
})

test('phone: the More panel lists the remaining views above the bottom bar', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only')
  await page.goto('/')
  await page.getByLabel('More').click()
  const settings = page.getByRole('link', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await page.waitForTimeout(400) // let the opening animation finish
  await page.screenshot({ path: 'e2e/.results/more-phone.png' })
  await settings.click({ trial: true })
})

test('the app opens and reloads without a connection (NFR-24, FR-79)', async ({ page, context, request }) => {
  await skipOnDevServer(request)
  await page.goto('/')
  await expect(page.getByTestId('connection-badge').first()).toHaveText('online')
  await waitForServiceWorker(page)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByTestId('connection-badge').first()).toHaveText('offline')
  // another address, as when the installed app is started again
  await page.goto('/catalog')
  await expect(page.getByRole('heading', { name: 'Catalog' }).first()).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByTestId('connection-badge').first()).toHaveText('online')
})
