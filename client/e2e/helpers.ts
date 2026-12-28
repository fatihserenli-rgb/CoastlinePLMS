import { expect, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test'

export const PASSWORD = 'secret-123'
const MAILPIT = 'http://localhost:8025'

export function newEmail(prefix = 'e2e') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}@example.com`
}

/** Waits for the newest e-mail to the address in Mailpit and returns the link with the given path. */
export async function linkFromMail(request: APIRequestContext, email: string, path: string): Promise<string> {
  let link: string | undefined
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)
        const { messages } = (await search.json()) as { messages: { ID: string }[] }
        for (const m of messages ?? []) {
          const msg = (await (await request.get(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string }
          const match = msg.Text.match(new RegExp(`https?://\\S+${path}\\?token=[A-Za-z0-9_-]+`))
          if (match) {
            link = match[0]
            return true
          }
        }
        return false
      },
      { message: `e-mail with ${path} link to ${email}`, timeout: 10000 },
    )
    .toBe(true)
  return link!
}

/** Registers through the REST interface and confirms the address; the browser context is then logged in. */
export async function createLoggedInAccount(context: BrowserContext, name = 'Ayşe Yılmaz') {
  const email = newEmail()
  const api = context.request
  const headers = { 'X-PLMS-Client': 'e2e' }
  expect((await api.post('/api/auth/register', { data: { name, email, password: PASSWORD }, headers })).status()).toBe(
    201,
  )
  const link = await linkFromMail(api, email, '/verify-email')
  const token = new URL(link).searchParams.get('token')
  expect((await api.post('/api/auth/verify-email', { data: { token }, headers })).status()).toBe(200)
  return email
}

export async function loginThroughForm(page: Page, email: string, password: string) {
  await page.getByLabel(/^E-mail address/).fill(email)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}

/** Skips the test on the dev server (`pnpm dev`): only the production build is kept on the device for offline use. */
export async function skipOnDevServer(request: APIRequestContext) {
  const vite = await request.get('/@vite/client')
  test.skip(
    vite.ok() && /javascript/.test(vite.headers()['content-type'] ?? ''),
    'needs the production build: pnpm start or docker compose up, with PLMS_BASE_URL=http://localhost:8080',
  )
}

/** Waits until the service worker controls the page, i.e. the app is stored on the device. */
export async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
}
