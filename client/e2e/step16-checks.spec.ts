import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount, linkFromMail, loginThroughForm } from './helpers'

// Step 16: final checks – the patron logs in on a second device (question after the tests of step 15) and the pages
// run under the Content Security Policy of the server (security headers).

const headers = { 'X-PLMS-Client': 'e2e' }

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: { commands: commands.map((c) => ({ id: crypto.randomUUID(), ...c })) },
  })
  const { results } = (await res.json()) as { results: { status: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

test('a patron logs in on a second device with the e-mail address and the password (FR-8)', async ({
  context,
  browser,
}) => {
  test.setTimeout(60_000)
  await createLoggedInAccount(context)
  const mehmet = crypto.randomUUID()
  const email = `mehmet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}@example.com`
  await push(context.request, [{ type: 'AddPatron', payload: { id: mehmet, name: 'Mehmet Kaya', email } }])
  expect((await context.request.put('/api/self-service', { headers, data: { enabled: true } })).status()).toBe(200)
  expect((await context.request.post(`/api/self-service/patrons/${mehmet}/invite`, { headers })).status()).toBe(200)
  const link = new URL(await linkFromMail(context.request, email, '/accept-invitation'))

  // the first device: the link of the e-mail
  const laptop = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  const first = await laptop.newPage()
  await first.goto(link.pathname + link.search)
  await first.getByLabel(/^Password/).fill('mehmet-pass-1')
  await first.getByLabel(/^Repeat password/).fill('mehmet-pass-1')
  await first.getByRole('button', { name: 'Create my login' }).click()
  await expect(first).toHaveURL(/\/my$/)

  // the second device (desktop or phone, as the project): the login form
  const phone = await browser.newContext({ ...test.info().project.use })
  const second = await phone.newPage()
  await second.goto('/login')
  await loginThroughForm(second, email, 'mehmet-pass-1')
  await expect(second).toHaveURL(/\/my$/)
  await expect(second.getByRole('heading', { name: 'My account' })).toBeVisible()
  await expect(second.getByText('Mehmet Kaya · ')).toBeVisible()
  await laptop.close()
  await phone.close()
})

test('the pages of the librarian run without violations of the Content Security Policy', async ({
  page,
  context,
}) => {
  const violations: string[] = []
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      ;(window as unknown as { __csp: string[] }).__csp ??= []
      ;(window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`)
    })
  })
  page.on('console', (m) => m.type() === 'error' && /Content Security Policy/i.test(m.text()) && violations.push(m.text()))
  await createLoggedInAccount(context)
  for (const path of ['/', '/catalog', '/catalog/new', '/patrons', '/loans', '/reports/inventory', '/lists', '/settings']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const seen = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])
    violations.push(...seen.map((v) => `${path}: ${v}`))
  }
  expect(violations).toEqual([])
})
