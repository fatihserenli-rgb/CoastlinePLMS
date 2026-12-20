import { expect, test } from '@playwright/test'
import { createLoggedInAccount, linkFromMail, loginThroughForm, newEmail, PASSWORD } from './helpers'

// Step 2: accounts and access – UC-1 Log In, UC-21 Register Account, UC-22 Reset Password (FR-1 – FR-3, FR-70 – FR-72)

test('UC-21, scenario registerAndInstall: a visitor registers, confirms the e-mail address and sees the empty library', async ({ page, request }) => {
  const email = newEmail('register')
  await page.goto('/register')
  await page.getByLabel(/^Name/).fill('Ayşe Yılmaz')
  await page.getByLabel(/^E-mail address/).fill(email)
  await page.getByLabel(/^Password/).fill(PASSWORD)
  await page.getByLabel(/^Repeat password/).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByTestId('check-mailbox')).toContainText(email)

  // before the confirmation, login is refused
  await page.goto('/login')
  await loginThroughForm(page, email, PASSWORD)
  await expect(page.getByRole('alert')).toContainText('not confirmed')

  // the link of the e-mail confirms the address and logs in
  const link = await linkFromMail(request, email, '/verify-email')
  await page.goto(link.replace(/^https?:\/\/[^/]+/, ''))
  await expect(page.getByTestId('verified')).toBeVisible()
  await page.getByRole('button', { name: 'Open my library' }).click()
  await expect(page.getByRole('heading', { name: /, Ayşe$/ })).toBeVisible()
  await page.screenshot({ path: `e2e/.results/step02-dashboard-${test.info().project.name}.png` })
})

test('FR-1: the library is not shown without login', async ({ page }) => {
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/)
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
  await page.screenshot({ path: `e2e/.results/step02-login-${test.info().project.name}.png` })
})

test('settings show the account and the default library policy', async ({ page, context }, info) => {
  const email = await createLoggedInAccount(context)
  await page.goto('/settings')
  await expect(page.getByRole('main').getByText(email)).toBeVisible()
  const policy = page.getByTestId('policy-card')
  await expect(policy.getByRole('row', { name: /Loan period\s*14 days/ })).toBeVisible()
  await expect(policy.getByRole('row', { name: /Daily fine rate\s*2,00 TL/ })).toBeVisible()
  await expect(policy.getByRole('row', { name: /Hold period\s*3 days/ })).toBeVisible()
  await page.screenshot({ path: `e2e/.results/step02-settings-${info.project.name}.png`, fullPage: true })
})

test('FR-72: logging out ends the session on this device', async ({ page, context }) => {
  await createLoggedInAccount(context)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  expect(await page.evaluate(() => localStorage.getItem('plms.session'))).toBeNull()
  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
})

test('FR-2: three wrong passwords block the login for 60 seconds', async ({ page, context }) => {
  const email = await createLoggedInAccount(context)
  await context.clearCookies()
  await page.goto('/login')
  for (const pw of ['wrong-one', 'wrong-two']) {
    await loginThroughForm(page, email, pw)
    await expect(page.getByRole('alert')).toContainText('wrong')
    await page.getByLabel(/^Password/).fill('')
  }
  await page.getByLabel(/^Password/).fill('wrong-three')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert')).toContainText(/Login is blocked for (60|59) more seconds/)
  await expect(page.getByRole('button', { name: 'Log in' })).toBeDisabled()
})

test('FR-3: the password can be changed in the settings', async ({ page, context }) => {
  const email = await createLoggedInAccount(context)
  await page.goto('/settings')
  await page.getByLabel(/^Current password/).fill(PASSWORD)
  await page.getByLabel(/^New password/).fill('changed-pass-1')
  await page.getByLabel(/^Repeat new password/).fill('changed-pass-1')
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Password changed')).toBeVisible()

  await page.getByRole('button', { name: 'Log out' }).click()
  await loginThroughForm(page, email, 'changed-pass-1')
  await expect(page.getByRole('heading', { name: /, Ayşe$/ })).toBeVisible()
})

test('UC-22: a forgotten password is replaced with a single-use link', async ({ page, context, request }) => {
  const email = await createLoggedInAccount(context)
  await context.clearCookies()
  await page.goto('/login')
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await page.getByLabel(/^E-mail address/).fill(email)
  await page.getByRole('button', { name: 'Send link' }).click()
  await expect(page.getByTestId('reset-sent')).toContainText('If an account exists for this address')

  const link = (await linkFromMail(request, email, '/reset-password')).replace(/^https?:\/\/[^/]+/, '')
  await page.goto(link)
  await page.getByLabel(/^New password/).fill('reset-pass-1')
  await page.getByLabel(/^Repeat new password/).fill('reset-pass-1')
  await page.getByRole('button', { name: 'Save new password' }).click()
  await expect(page.getByTestId('password-changed')).toBeVisible()

  // the link works only once
  await page.goto(link)
  await page.getByLabel(/^New password/).fill('another-pass-1')
  await page.getByLabel(/^Repeat new password/).fill('another-pass-1')
  await page.getByRole('button', { name: 'Save new password' }).click()
  await expect(page.getByRole('alert')).toContainText('already been used')

  await page.goto('/login')
  await loginThroughForm(page, email, 'reset-pass-1')
  await expect(page.getByRole('heading', { name: /, Ayşe$/ })).toBeVisible()
})
