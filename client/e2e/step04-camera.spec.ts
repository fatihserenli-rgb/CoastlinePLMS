import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// NFR-21, FR-13: reading an ISBN with the camera. Chromium shows a picture of the barcode of Dune
// (docs/test-rehberi/barkod-dune.svg) as the camera image.
const frame = fileURLToPath(new URL('./fixtures/dune-barcode.mjpeg', import.meta.url))

test.use({
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-video-capture=${frame}`,
    ],
  },
  permissions: ['camera'],
})

test('the camera reads the ISBN of a book and finds it in the catalog', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'desktop', 'one browser is enough for the camera test')
  await createLoggedInAccount(context)
  const id = randomUUID()
  await context.request.post('/api/sync/push', {
    headers: { 'X-PLMS-Client': 'e2e' },
    data: {
      commands: [
        {
          id: randomUUID(),
          type: 'AddMediaItem',
          createdAt: new Date().toISOString(),
          payload: {
            id,
            item: { kind: 'BOOK', title: 'Dune', authors: ['Frank Herbert'], isbn: '9780441013593', tags: [] },
            firstCopy: { id: randomUUID(), condition: 'GOOD' },
          },
        },
      ],
    },
  })

  await page.goto('/scan')
  await expect(page.getByTestId('camera')).toBeVisible()
  const result = page.getByTestId('scan-result')
  await expect(result).toContainText('ISBN 9780441013593 · found in your catalog', { timeout: 15_000 })
  await expect(result).toContainText('Dune')
  await expect(page.getByText('Scanning paused')).toBeVisible() // the camera stops after a hit
})
