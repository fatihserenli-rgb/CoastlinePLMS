import { expect, test } from '@playwright/test'
import { createLoggedInAccount, loginThroughForm, PASSWORD } from './helpers'

// Step 6: UC-2 Manage Patron Accounts (FR-4 – FR-7) and UC-18 Configure Library Policy (FR-65)

test('UC-2: add, change, deactivate and reactivate a patron; a second device sees it', async ({ page, browser }) => {
  const email = await createLoggedInAccount(page.context())
  await page.goto('/patrons')
  await expect(page.getByTestId('no-patrons')).toBeVisible()
  await page.getByTestId('no-patrons').getByRole('link', { name: 'New patron' }).click()

  // UC-2 3a: without a contact detail nothing is saved
  await page.getByLabel(/^Name/).fill('Mehmet Kaya')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Enter an e-mail address or a phone number (at least one).').first()).toBeVisible()
  await page.getByLabel('E-mail address').fill('Mehmet.Kaya@Example.com')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('heading', { name: 'Mehmet Kaya' })).toBeVisible()
  await expect(page.getByTestId('patron-status')).toHaveText('Active')
  await expect(page.getByText('mehmet.kaya@example.com')).toBeVisible()

  // FR-5: change the details
  await page.getByRole('link', { name: 'Edit' }).click()
  await page.getByLabel('Phone number').fill('0532 111 22 33')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('0532 111 22 33')).toBeVisible()

  // a second device of the librarian sees the patron
  const other = await browser.newContext()
  const second = await other.newPage()
  await second.goto('/login')
  await loginThroughForm(second, email, PASSWORD)
  await expect(second.getByRole('heading', { name: /Good|Hello/ })).toBeVisible()
  await second.goto('/patrons')
  await expect(second.getByTestId('patron-item')).toContainText('Mehmet Kaya', { timeout: 10_000 })
  await expect(second.getByTestId('patron-item')).toContainText('0532 111 22 33')

  // FR-6: deactivate – the other device follows
  await page.getByRole('button', { name: 'Deactivate' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click()
  await expect(page.getByTestId('patron-status')).toHaveText('Deactivated')
  await page.screenshot({ path: `e2e/.results/step06-patron-${test.info().project.name}.png`, fullPage: true })
  await expect(second.getByTestId('patron-count')).toHaveText('0 active · 1 deactivated', { timeout: 10_000 })

  await page.getByRole('button', { name: 'Reactivate' }).click()
  await expect(page.getByTestId('patron-status')).toHaveText('Active')
  await expect(second.getByTestId('patron-count')).toHaveText('1 active · 0 deactivated', { timeout: 10_000 })
  await other.close()
})

test('UC-2: the e-mail address of another patron is refused', async ({ page }) => {
  await createLoggedInAccount(page.context())
  for (const name of ['Zeynep Ak', 'Someone Else']) {
    await page.goto('/patrons/new')
    await page.getByLabel(/^Name/).fill(name)
    await page.getByLabel('E-mail address').fill('zeynep@example.com')
    await page.getByRole('button', { name: 'Save' }).click()
  }
  await expect(page.getByText('Another patron (Zeynep Ak) already uses the e-mail address zeynep@example.com.')).toBeVisible()
})

test('UC-18: the policy is changed, validated and synchronised', async ({ page, context }) => {
  await createLoggedInAccount(context)
  await page.goto('/settings')
  const card = page.getByTestId('policy-card')
  await card.getByRole('button', { name: 'Edit' }).click()
  await card.getByLabel('Hold period').fill('0')
  await card.getByRole('button', { name: 'Save policy' }).click()
  await expect(card.getByText('The hold period must be between 1 and 30 days.')).toBeVisible()

  await card.getByLabel('Hold period').fill('5')
  await card.getByLabel('Loan period').fill('21')
  await card.getByRole('button', { name: 'Save policy' }).click()
  await expect(card).toContainText('21 days')
  await expect(card).toContainText('5 days')

  // stored on the server
  await expect(async () => {
    const pull = await (await context.request.get('/api/sync/pull?since=0')).json()
    const policy = pull.changes.filter((c: { type: string }) => c.type === 'libraryPolicy').pop()
    expect(policy.data).toMatchObject({ loanPeriodDays: 21, holdPeriodDays: 5 })
  }).toPass()
})

test('offline: a patron added without connection is sent later (FR-79)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  await page.goto('/patrons')
  await expect(page.getByTestId('no-patrons')).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('link', { name: 'New patron' }).first().click()
  await page.getByLabel(/^Name/).fill('Elif Şahin')
  await page.getByLabel('Phone number').fill('0533 444 55 66')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Not synchronised')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Not synchronised')).toBeHidden({ timeout: 15_000 })
  const pull = await (await context.request.get('/api/sync/pull?since=0')).json()
  expect(pull.changes.some((c: { type: string; data: { name: string } }) => c.type === 'patron' && c.data.name === 'Elif Şahin')).toBe(true)
})
