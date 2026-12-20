import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyItemData, type MediaItem } from '../../catalog/types'
import { db, PlmsDatabase } from '../../sync/db'
import { SyncEngine } from '../../sync/engine'
import { item, patron, put, setPolicy } from '../../test/library'
import { AYSE, apiError, mockApi, renderApp, setScreen } from '../../test/render'

// UC-19 (FR-67 – FR-69, FR-77, NFR-7) and the deletion of personal data (NFR-26, KVKK) on the device

const SETTINGS = {
  'GET /api/auth/me': { status: 200, body: AYSE },
  'GET /api/notifications/settings': {
    status: 200,
    body: { emailReminders: false, readingReminders: true, pushPublicKey: 'k', pushOnThisDevice: false },
  },
  'GET /api/devices': { status: 200, body: [] },
}
const AUTO = [
  { id: 'a1', createdAt: '2026-11-12T03:00:00Z', reason: 'DAILY', sizeBytes: 5300 },
  { id: 'a2', createdAt: '2026-11-11T09:30:00Z', reason: 'BEFORE_RESTORE', sizeBytes: 4100 },
]
const BACKUP = {
  format: 'plms-backup',
  formatVersion: 1,
  createdAt: '2026-11-10T18:00:00Z',
  libraryName: "Ayşe's library",
  counts: { media_item: 12, copy: 15, patron: 4, loan: 7 },
  checksum: 'x',
  data: {},
}

afterEach(() => vi.unstubAllGlobals())

beforeEach(async () => {
  setScreen('wide')
  localStorage.clear()
  await db.wipe()
  await setPolicy()
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})

const fileInput = (accept: string) =>
  [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')].find((i) => i.accept.includes(accept))!

describe('backup and restore (FR-67, FR-68, NFR-7)', () => {
  it('saves a backup file, lists the automatic backups and restores a chosen file', async () => {
    const { calls } = mockApi({
      ...SETTINGS,
      'GET /api/data/auto-backups': { status: 200, body: AUTO },
      'GET /api/data/backup': {
        status: 200,
        body: BACKUP,
        headers: { 'Content-Disposition': 'attachment; filename="plms-backup-2026-11-12.json"' },
      },
      'POST /api/data/restore': { status: 200, body: { backupCreatedAt: BACKUP.createdAt, counts: BACKUP.counts } },
      'POST /api/sync/push': { status: 200, body: { results: [] } },
      'GET /api/sync/pull': { status: 200, body: { changes: [], latestVersion: 1, hasMore: false, epoch: 1 } },
    })
    renderApp('/settings')
    const card = await screen.findByTestId('data-card')
    const rows = await within(card).findAllByTestId('auto-backup')
    expect(rows[0]).toHaveTextContent('12.11.2026')
    expect(rows[1]).toHaveTextContent('before a restore')

    await userEvent.click(within(card).getByRole('button', { name: 'Back up' }))
    expect(await screen.findByText(/plms-backup-2026-11-12\.json contains all data of your library/)).toBeInTheDocument()

    // UC-19 step 3: the librarian chooses the file and sees what it contains before confirming
    const file = new File([JSON.stringify(BACKUP)], 'plms-backup-2026-11-10.json', { type: 'application/json' })
    await userEvent.upload(fileInput('json'), file)
    const confirm = await screen.findByRole('dialog', { name: 'Restore “plms-backup-2026-11-10.json”?' })
    expect(confirm).toHaveTextContent("Backup of “Ayşe's library” from 10.11.2026")
    expect(confirm).toHaveTextContent('12 items, 15 copies, 4 patrons, 7 loans')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Restore' }))
    expect(await screen.findByText(/replaced the data of your library/)).toBeInTheDocument()
    const restore = calls.find((c) => c.key === 'POST /api/data/restore')!
    expect(restore.body).toBeInstanceOf(File)
    expect(restore.headers['Content-Type']).toBe('application/json')
  })

  it('a file that is no backup is refused by the server and nothing changes (UC-19 3a)', async () => {
    mockApi({
      ...SETTINGS,
      'GET /api/data/auto-backups': { status: 200, body: [] },
      'POST /api/data/restore': apiError(400, 'VALIDATION', 'The file is not a PLMS backup.', 'Choose a file that PLMS saved.'),
    })
    renderApp('/settings')
    const card = await screen.findByTestId('data-card')
    expect(await within(card).findByText(/No automatic backup yet/)).toBeInTheDocument()
    await userEvent.upload(fileInput('json'), new File(['hello'], 'notes.json', { type: 'application/json' }))
    const confirm = await screen.findByRole('dialog')
    expect(confirm).toHaveTextContent('This file does not look like a PLMS backup.')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Restore' }))
    expect(await within(card).findByText('The file is not a PLMS backup.')).toBeInTheDocument()
  })
})

describe('CSV (FR-69, FR-77)', () => {
  it('imports a catalog and lists the rows that could not be imported', async () => {
    const { calls } = mockApi({
      ...SETTINGS,
      'GET /api/data/auto-backups': { status: 200, body: [] },
      'POST /api/data/import/catalog': {
        status: 200,
        body: {
          items: 3,
          copies: 4,
          rows: 6,
          problems: [
            { row: 5, title: 'National Geographic', message: 'The type “Magazine” is unknown; it must be Book or DVD.' },
            { row: 7, title: 'Dune', message: '“Dune” is already in the catalog; it was not imported again.' },
          ],
        },
      },
      'POST /api/sync/push': { status: 200, body: { results: [] } },
      'GET /api/sync/pull': { status: 200, body: { changes: [], latestVersion: 1, hasMore: false, epoch: 0 } },
    })
    renderApp('/settings')
    await screen.findByTestId('data-card')
    await userEvent.upload(fileInput('csv'), new File(['Type,Title\nBook,Dune'], 'catalog.csv', { type: 'text/csv' }))
    const dialog = await screen.findByRole('dialog', { name: 'Import finished' })
    expect(within(dialog).getByTestId('import-summary')).toHaveTextContent('3 items with 4 copies imported from 6 rows.')
    expect(dialog).toHaveTextContent('2 rows could not be imported')
    expect(within(dialog).getAllByTestId('import-problem').map((r) => r.textContent)).toEqual([
      '5National GeographicThe type “Magazine” is unknown; it must be Book or DVD.',
      '7Dune“Dune” is already in the catalog; it was not imported again.',
    ])
    expect(calls.find((c) => c.key === 'POST /api/data/import/catalog')!.headers['Content-Type']).toBe('text/csv')
  })
})

describe('the library is restored on another device (FR-68)', () => {
  let local: PlmsDatabase
  let engine: SyncEngine
  const serverItem = (id: string, title: string, version: number): MediaItem => ({
    ...emptyItemData('BOOK'),
    id,
    title,
    authors: ['Frank Herbert'],
    createdAt: 'x',
    updatedAt: 'x',
    version,
  })
  beforeEach(() => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    local = new PlmsDatabase(`test-${crypto.randomUUID()}`)
    engine = new SyncEngine(local, { debounceMs: 10_000_000, pollMs: 10_000_000 })
  })
  afterEach(() => {
    engine.stop()
    local.close()
  })

  it('removes the local copy and downloads the restored library; unsent changes stay', async () => {
    let epoch = 0
    mockApi({
      'POST /api/sync/push': () => ({ status: 503, body: { code: 'DOWN', message: 'down', hint: '' } }),
      'GET /api/sync/pull': () =>
        epoch === 0
          ? {
              status: 200,
              body: {
                changes: [
                  { type: 'mediaItem', id: 'dune', version: 3, deleted: false, data: serverItem('dune', 'Dune', 3) },
                  { type: 'mediaItem', id: 'neuro', version: 4, deleted: false, data: serverItem('neuro', 'Neuromancer', 4) },
                ],
                latestVersion: 4,
                hasMore: false,
                epoch: 0,
              },
            }
          : {
              status: 200,
              body: {
                changes: [{ type: 'mediaItem', id: 'dune', version: 20, deleted: false, data: serverItem('dune', 'Dune', 20) }],
                latestVersion: 20,
                hasMore: false,
                epoch: 1,
              },
            },
    })
    await engine.syncNow()
    expect(await local.items.count()).toBe(2)

    // an unsent change of this device (the server cannot be reached for pushes in this test)
    await engine.enqueue('UpdateMediaItem', { id: 'dune', changes: { genre: 'Science fiction' } })
    epoch = 1 // another device restored a backup without Neuromancer
    mockApi({
      'POST /api/sync/push': () => ({ status: 503, body: { code: 'DOWN', message: 'down', hint: '' } }),
      'GET /api/sync/pull': (/* since */) => ({
        status: 200,
        body: {
          changes: [{ type: 'mediaItem', id: 'dune', version: 20, deleted: false, data: serverItem('dune', 'Dune', 20) }],
          latestVersion: 20,
          hasMore: false,
          epoch: 1,
        },
      }),
    })
    // the push fails, so the download runs on its own here
    await (engine as unknown as { pullAll(): Promise<void> }).pullAll()

    expect(await local.items.get('neuro')).toBeUndefined()
    expect((await local.items.get('dune'))?.genre).toBe('Science fiction') // still shown on top
    expect(await local.getMeta('epoch')).toBe(1)
    expect(await local.outbox.count()).toBe(1)
  })
})

describe('deleting personal data (NFR-26, KVKK)', () => {
  it('deletes the personal data of a deactivated patron', async () => {
    await put({ patrons: [{ ...patron('can', 'Can Demir'), status: 'DEACTIVATED' }], items: [item('dune', 'Dune')] })
    mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
    renderApp('/patrons/can')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete personal data' }))
    const confirm = await screen.findByRole('dialog', { name: 'Delete the personal data of Can Demir?' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete personal data' }))
    expect(await screen.findByRole('heading', { name: 'Deleted patron' })).toBeInTheDocument()
    expect(screen.getByTestId('deactivated-note')).toHaveTextContent('The personal data of this patron was deleted (KVKK).')
    expect(screen.queryByRole('button', { name: 'Reactivate' })).not.toBeInTheDocument()
    const [cmd] = await db.outbox.toArray()
    expect(cmd).toMatchObject({ type: 'ErasePatron', payload: { id: 'can' }, summary: 'Delete the personal data of Can Demir' })
    expect(await db.patrons.get('can')).toMatchObject({ name: 'Deleted patron', email: null, phone: null })
  })

  it('deletes the account after the password and the word DELETE', async () => {
    await put({ items: [item('dune', 'Dune')] })
    const { calls } = mockApi({
      ...SETTINGS,
      'GET /api/data/auto-backups': { status: 200, body: [] },
      'POST /api/auth/delete-account': (body) =>
        (body as { password: string }).password === 'secret-123'
          ? { status: 204 }
          : apiError(400, 'WRONG_CURRENT_PASSWORD', 'The password is wrong.', 'Enter the password you use to log in.'),
    })
    renderApp('/settings')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete account…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete the account?' })
    const submit = within(dialog).getByRole('button', { name: 'Delete account and data' })
    await userEvent.type(within(dialog).getByLabelText('Your password'), 'wrong-pass')
    expect(submit).toBeDisabled()
    await userEvent.type(within(dialog).getByLabelText('Type DELETE to confirm'), 'DELETE')
    await userEvent.click(submit)
    expect(await within(dialog).findByText('The password is wrong.')).toBeInTheDocument()

    await userEvent.clear(within(dialog).getByLabelText('Your password'))
    await userEvent.type(within(dialog).getByLabelText('Your password'), 'secret-123')
    await userEvent.click(submit)
    expect(await screen.findByTestId('deleted-note')).toHaveTextContent('The account, the library and all its data were deleted')
    await waitFor(async () => expect(await db.items.count()).toBe(0))
    expect(calls.filter((c) => c.key === 'POST /api/auth/delete-account')).toHaveLength(2)
  })
})
