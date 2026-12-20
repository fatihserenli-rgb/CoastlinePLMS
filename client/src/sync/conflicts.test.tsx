import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyItemData, type MediaItem } from '../catalog/types'
import { item, patron, put, setPolicy, copy } from '../test/library'
import { AYSE, apiError, mockApi, renderApp, setScreen } from '../test/render'
import { db, PlmsDatabase, type ConflictEntry } from './db'
import { SyncEngine } from './engine'

// FR-81 / UC-23 4a (conflicts between devices), FR-82 / UC-24 (devices) and NFR-6 (no change made offline is lost)

const serverItem = (id: string, version: number, title = 'Dune'): MediaItem => ({
  ...emptyItemData('BOOK'),
  id,
  title,
  authors: ['Frank Herbert'],
  createdAt: 'x',
  updatedAt: 'x',
  version,
})

afterEach(() => vi.unstubAllGlobals())

describe('the sync engine (FR-81)', () => {
  let local: PlmsDatabase
  let engine: SyncEngine
  beforeEach(() => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    local = new PlmsDatabase(`test-${crypto.randomUUID()}`)
    engine = new SyncEngine(local, { debounceMs: 10_000_000, pollMs: 10_000_000 })
  })
  afterEach(() => {
    engine.stop()
    local.close()
  })

  it('sends the values it showed with an edit and keeps a conflicting change for the librarian', async () => {
    await local.serverItems.put(serverItem('i1', 3))
    await local.items.put(serverItem('i1', 3))
    const { calls } = mockApi({
      'POST /api/sync/push': (body) => ({
        status: 200,
        body: {
          results: (body as { commands: { id: string }[] }).commands.map((c) => ({
            commandId: c.id,
            status: 'CONFLICT',
            code: 'CONFLICT',
            message: '“Dune (1965)” was changed on another device in the meantime.',
            hint: 'Choose the version to keep.',
            details: { kind: 'EDIT', fields: [{ field: 'title', mine: 'Dune – Deluxe', theirs: 'Dune (1965)' }] },
          })),
        },
      }),
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [{ type: 'mediaItem', id: 'i1', version: 5, deleted: false, data: serverItem('i1', 5, 'Dune (1965)') }],
          latestVersion: 5,
          hasMore: false,
        },
      },
    })
    await engine.enqueue('UpdateMediaItem', { id: 'i1', changes: { title: 'Dune – Deluxe' } })
    expect((await local.items.get('i1'))?.title).toBe('Dune – Deluxe') // at once, also offline
    await engine.syncNow()

    const sent = calls.find((c) => c.key === 'POST /api/sync/push')!.body as {
      commands: { payload: { before: unknown } }[]
    }
    expect(sent.commands[0].payload.before).toEqual({ title: 'Dune' })
    // not applied: the version of the other device is shown until the librarian chooses
    expect((await local.items.get('i1'))?.title).toBe('Dune (1965)')
    expect(await local.outbox.count()).toBe(0)
    expect(await local.conflicts.toArray()).toEqual([
      expect.objectContaining({
        type: 'UpdateMediaItem',
        summary: 'Change “Dune”',
        details: { kind: 'EDIT', fields: [{ field: 'title', mine: 'Dune – Deluxe', theirs: 'Dune (1965)' }] },
      }),
    ])
  })
})

// ------------------------------------------------------------------ the dialog

const conflict = (over: Partial<ConflictEntry>): ConflictEntry => ({
  commandId: 'cmd1',
  type: 'UpdateMediaItem',
  payload: { id: 'dune', changes: { title: 'Dune – Deluxe', genre: 'Science fiction' }, before: { title: 'Dune' } },
  createdAt: '2026-11-12T08:15:00Z',
  summary: 'Change “Dune”',
  message: '“Dune (1965)” was changed on another device in the meantime.',
  details: { kind: 'EDIT', fields: [{ field: 'title', mine: 'Dune – Deluxe', theirs: 'Dune (1965)' }] },
  at: '2026-11-12T09:00:00Z',
  ...over,
})

const outbox = async () => (await db.outbox.toArray()).map((e) => ({ type: e.type, payload: e.payload, createdAt: e.createdAt }))

describe('ConflictDialog (FR-81, UC-23 4a)', () => {
  beforeEach(async () => {
    setScreen('wide')
    await db.wipe()
    await setPolicy()
    await put({
      items: [{ ...item('dune', 'Dune (1965)') }],
      copies: [copy('d1', 'dune', 1, 'ON_LOAN')],
      patrons: [patron('mehmet', 'Mehmet Kaya'), patron('elif', 'Elif Şahin')],
    })
    mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
  })

  async function openDialog() {
    renderApp('/')
    const banner = await screen.findByTestId('conflict-banner')
    expect(banner).toHaveTextContent('1 change of this device conflicts with changes made on another device.')
    await userEvent.click(within(banner).getByRole('button', { name: 'Resolve' }))
    return screen.findByRole('dialog', { name: 'Resolve conflicts' })
  }

  it('shows both versions; "Keep the other version" still saves the changes that did not conflict', async () => {
    await db.conflicts.add(conflict({}))
    const dialog = await openDialog()
    expect(within(dialog).getByTestId('conflict-field')).toHaveTextContent('TitleDune – DeluxeDune (1965)')
    expect(dialog).toHaveTextContent('Your other changes (Genre) did not conflict and are saved either way.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep the other version' }))

    await waitFor(async () => expect(await db.conflicts.count()).toBe(0))
    expect(await outbox()).toEqual([
      {
        type: 'UpdateMediaItem',
        payload: { id: 'dune', changes: { genre: 'Science fiction' }, before: { genre: null } },
        createdAt: expect.any(String),
      },
    ])
    expect((await db.items.get('dune'))?.title).toBe('Dune (1965)')
    await waitFor(() => expect(screen.queryByTestId('conflict-banner')).not.toBeInTheDocument())
  })

  it('"Keep this device\'s version" sends the change again against the newest version', async () => {
    await db.conflicts.add(conflict({}))
    const dialog = await openDialog()
    await userEvent.click(within(dialog).getByRole('button', { name: "Keep this device's version" }))
    await waitFor(async () => expect(await db.outbox.count()).toBe(1))
    expect((await outbox())[0].payload).toEqual({
      id: 'dune',
      changes: { title: 'Dune – Deluxe', genre: 'Science fiction' },
      before: { title: 'Dune (1965)', genre: null },
    })
    expect((await db.items.get('dune'))?.title).toBe('Dune – Deluxe')
  })

  it('two devices lent the same copy: keeping this device\'s loan cancels the other one', async () => {
    const lend = {
      id: 'loan-phone',
      copyId: 'd1',
      patronId: 'elif',
      mediaItemId: 'dune',
      loanDate: '2026-11-12',
      dueDate: '2026-11-26',
      copyVersion: 1,
      terms: { loanPeriodDays: 14, maxRenewals: 2, dailyFineRate: 2, gracePeriodDays: 1, maxFinePerLoan: 50 },
    }
    await db.conflicts.add(
      conflict({
        type: 'LendCopy',
        payload: lend,
        summary: 'Lend “Dune (1965)” to Elif Şahin',
        message: 'Dune (copy 1) was lent to Mehmet Kaya on another device in the meantime.',
        details: {
          kind: 'LOAN',
          copy: 'Dune (copy 1)',
          loanId: 'loan-laptop',
          patronId: 'mehmet',
          patronName: 'Mehmet Kaya',
          loanDate: '2026-11-12',
          dueDate: '2026-11-26',
          myPatronName: 'Elif Şahin',
        },
      }),
    )
    const dialog = await openDialog()
    expect(within(dialog).getByTestId('conflict-mine')).toHaveTextContent('Lent to Elif Şahin')
    expect(within(dialog).getByTestId('conflict-theirs')).toHaveTextContent('Lent to Mehmet Kaya on 12.11.2026, due 26.11.2026')
    await userEvent.click(within(dialog).getByRole('button', { name: "Keep this device's version" }))
    await waitFor(async () => expect(await db.outbox.count()).toBe(1))
    // the loan keeps the time it was made on this device (FR-27: its loan date)
    expect(await outbox()).toEqual([
      { type: 'LendCopy', payload: { ...lend, replaceLoanId: 'loan-laptop' }, createdAt: '2026-11-12T08:15:00Z' },
    ])
  })
})

// ------------------------------------------------------------------ devices (FR-82)

const DEVICES = [
  {
    id: 's1',
    name: 'Chrome on Windows',
    platform: 'Windows',
    signedInAt: '2026-11-01T10:00:00Z',
    lastSeenAt: '2026-11-12T09:00:00Z',
    lastSyncedAt: '2026-11-12T09:00:00Z',
    current: true,
  },
  {
    id: 's2',
    name: 'Chrome on Android',
    platform: 'Android',
    signedInAt: '2026-11-05T10:00:00Z',
    lastSeenAt: '2026-11-11T19:00:00Z',
    lastSyncedAt: '2026-11-11T19:00:00Z',
    current: false,
  },
]

describe('the device list (FR-82, UC-24)', () => {
  beforeEach(async () => {
    setScreen('wide')
    await db.wipe()
    await setPolicy()
  })

  it('lists the devices with platform and last synchronisation and signs one out', async () => {
    let devices = DEVICES
    const { calls } = mockApi({
      'GET /api/auth/me': { status: 200, body: AYSE },
      'GET /api/notifications/settings': { status: 200, body: { emailReminders: false, readingReminders: true, pushPublicKey: 'k', pushOnThisDevice: false } },
      'GET /api/devices': () => ({ status: 200, body: devices }),
      'DELETE /api/devices/s2': () => {
        devices = DEVICES.slice(0, 1)
        return { status: 204 }
      },
    })
    renderApp('/settings')
    const card = await screen.findByTestId('devices-card')
    const rows = await within(card).findAllByTestId('device')
    expect(rows[0]).toHaveTextContent('Chrome on WindowsThis deviceWindows · last synchronised 12.11.2026')
    expect(rows[1]).toHaveTextContent('Chrome on AndroidAndroid · last synchronised 11.11.2026')
    await userEvent.click(within(rows[1]).getByRole('button', { name: 'Sign out Chrome on Android' }))
    const confirm = await screen.findByRole('dialog', { name: 'Sign out “Chrome on Android”?' })
    expect(confirm).toHaveTextContent('Changes made on it that have not been synchronised yet are lost.')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(within(card).getAllByTestId('device')).toHaveLength(1))
    expect(calls.some((c) => c.key === 'DELETE /api/devices/s2')).toBe(true)
  })
})

// ------------------------------------------------------------------ the end of a session (UC-24 step 4, NFR-6)

describe('when the server ends the session of this device', () => {
  beforeEach(async () => {
    setScreen('wide')
    localStorage.clear()
    await db.wipe()
    await setPolicy()
    await put({ items: [item('dune', 'Dune')] })
    await db.setMeta('userId', AYSE.user.id)
  })

  it('signed out from another device: the library data is removed (UC-24 step 4)', async () => {
    mockApi({
      'GET /api/auth/me': apiError(401, 'SIGNED_OUT', 'This device was signed out from another device.', 'Log in again.'),
    })
    renderApp('/')
    expect(await screen.findByTestId('signed-out-note')).toHaveTextContent('the library data stored on it was removed')
    await waitFor(async () => expect(await db.items.count()).toBe(0))
  })

  it('expired with unsent changes: they are kept and sent after the next login (NFR-6)', async () => {
    await db.outbox.add({
      id: 'cmd1',
      type: 'UpdateMediaItem',
      payload: { id: 'dune', changes: { genre: 'Science fiction' } },
      createdAt: '2026-11-12T08:00:00Z',
      state: 'pending',
      summary: 'Change “Dune”',
    })
    const { calls } = mockApi({
      'GET /api/auth/me': apiError(401, 'UNAUTHENTICATED', 'You are not logged in.', 'Log in.'),
      'POST /api/auth/login': { status: 200, body: AYSE },
      'POST /api/sync/push': { status: 200, body: { results: [{ commandId: 'cmd1', status: 'APPLIED' }] } },
      'GET /api/sync/pull': { status: 200, body: { changes: [], latestVersion: 1, hasMore: false } },
    })
    renderApp('/')
    expect(await screen.findByTestId('kept-changes-note')).toHaveTextContent(
      '1 change made on this device has not been synchronised yet. It is kept: log in again with the same account to send it.',
    )
    expect(await db.outbox.count()).toBe(1)
    expect(await db.items.count()).toBe(1)

    await userEvent.type(screen.getByLabelText(/E-mail address/), 'ayse@example.com')
    await userEvent.type(screen.getByLabelText(/^Password/), 'secret-123')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(calls.some((c) => c.key === 'POST /api/sync/push')).toBe(true))
    const push = calls.find((c) => c.key === 'POST /api/sync/push')!.body as { commands: { id: string }[] }
    expect(push.commands.map((c) => c.id)).toEqual(['cmd1'])
  })

  it('expired without unsent changes: the data is removed as before', async () => {
    mockApi({ 'GET /api/auth/me': apiError(401, 'UNAUTHENTICATED', 'You are not logged in.', 'Log in.') })
    renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.queryByTestId('kept-changes-note')).not.toBeInTheDocument()
    await waitFor(async () => expect(await db.items.count()).toBe(0))
  })
})
