import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import { createLoggedInAccount, PASSWORD } from './helpers'

// Step 16: the desktop application (NFR-24, NFR-31: the same client in Electron).

const desktopDir = join(import.meta.dirname, '..', '..', 'desktop')
const electronPath = createRequire(join(desktopDir, 'package.json'))('electron') as unknown as string

async function launch(url: string) {
  return electron.launch({
    executablePath: electronPath,
    // a fresh user data folder: no session and no saved address of an earlier run
    args: [desktopDir],
    env: { ...process.env, PLMS_URL: url, PLMS_USER_DATA: mkdtempSync(join(tmpdir(), 'plms-desktop-')) },
  })
}

test.describe('desktop app', () => {
  test.skip(({ isMobile }) => isMobile, 'the desktop app is not a phone')

  test('opens PLMS from its server; the librarian logs in (NFR-24)', async ({ context, baseURL }) => {
    test.setTimeout(90_000)
    const email = await createLoggedInAccount(context)
    const app = await launch(baseURL!)
    try {
      const window = await app.firstWindow()
      await expect(window.getByRole('heading', { name: 'Log in' })).toBeVisible({ timeout: 30_000 })
      await window.getByLabel(/^E-mail address/).fill(email)
      await window.getByLabel(/^Password/).fill(PASSWORD)
      await window.getByRole('button', { name: 'Log in' }).click()
      await expect(window.getByRole('heading', { name: /, Ayşe$/ })).toBeVisible({ timeout: 30_000 })
      await expect(window.getByTestId('desktop-app')).toHaveText('You are using the PLMS desktop app.')
      expect(await window.title()).toContain('PLMS')
      await window.screenshot({ path: 'e2e/.results/step16-desktop.png' })
    } finally {
      await app.close()
    }
  })

  test('says when its server cannot be reached and lets the address be changed', async ({ baseURL }) => {
    const app = await launch('http://localhost:9')
    try {
      const window = await app.firstWindow()
      await expect(window.getByRole('heading', { name: 'PLMS cannot reach its server' })).toBeVisible({ timeout: 30_000 })
      await expect(window.getByLabel('Server address')).toHaveValue('http://localhost:9')
      await window.getByLabel('Server address').fill(baseURL!)
      await window.getByRole('button', { name: 'Open' }).click()
      await expect(window.getByRole('heading', { name: 'Log in' })).toBeVisible({ timeout: 30_000 })
    } finally {
      await app.close()
    }
  })
})
