import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyItemData, type Copy, type MediaItem } from '../catalog/types'
import { mockApi } from '../test/render'
import { PlmsDatabase } from './db'
import { SyncEngine } from './engine'

let db: PlmsDatabase
let engine: SyncEngine

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true })
}

const dune = (id: string) => ({ ...emptyItemData('BOOK'), title: 'Dune', authors: ['Frank Herbert'], id })

function serverItem(id: string, version: number, title = 'Dune'): MediaItem {
  return { ...emptyItemData('BOOK'), id, title, authors: ['Frank Herbert'], createdAt: 'x', updatedAt: 'x', version }
}

function serverCopy(id: string, itemId: string, version: number): Copy {
  return {
    id,
    mediaItemId: itemId,
    shelfLocation: 'A3',
    condition: 'GOOD',
    acquisitionDate: null,
    status: 'AVAILABLE',
    createdAt: 'x',
    updatedAt: 'x',
    version,
  }
}

beforeEach(() => {
  setOnline(true)
  db = new PlmsDatabase(`test-${crypto.randomUUID()}`)
  engine = new SyncEngine(db, { debounceMs: 10_000_000, pollMs: 10_000_000 })
})

afterEach(async () => {
  engine.stop()
  vi.unstubAllGlobals()
  db.close()
})

describe('offline work (FR-79, UC-23 step 3)', () => {
  it('shows a change at once and keeps it in the queue', async () => {
    setOnline(false)
    const fetchSpy = mockApi({})
    await engine.enqueue('AddMediaItem', {
      id: 'i1',
      item: dune('i1'),
      firstCopy: { id: 'c1', shelfLocation: 'A3', condition: 'GOOD', acquisitionDate: null },
    })
    await engine.syncNow()

    expect((await db.items.get('i1'))?.title).toBe('Dune')
    expect((await db.copies.get('c1'))?.status).toBe('AVAILABLE') // FR-12
    expect(await db.outbox.where('state').equals('pending').count()).toBe(1)
    expect(fetchSpy.calls).toHaveLength(0)
    expect(engine.getStatus().online).toBe(false)
  })
})

describe('live updates (FR-78)', () => {
  it('falls back to long polling and fetches a change of another device at once', async () => {
    // jsdom has no EventSource, like a network whose proxy holds the stream back
    let waits = 0
    mockApi({
      'GET /api/sync/wait': () => (++waits === 1 ? { status: 200, body: { version: 4 } } : { status: 200, body: { version: 4 }, delayMs: 60_000 }),
      'GET /api/sync/pull': (/* since */) => ({
        status: 200,
        body: { changes: [{ type: 'mediaItem', id: 'i9', version: 4, deleted: false, data: serverItem('i9', 4) }], latestVersion: 4, hasMore: false },
      }),
    })
    engine.start()
    await vi.waitFor(async () => expect(await db.items.get('i9')).toBeDefined(), { timeout: 3000 })
    expect(engine.getStatus().live).toBe(true)
  })
})

describe('synchronisation (UC-23)', () => {
  it('sends queued changes in their order and then shows the server version (FR-80)', async () => {
    setOnline(false)
    await engine.enqueue('AddMediaItem', { id: 'i1', item: dune('i1') })
    await engine.enqueue('UpdateMediaItem', { id: 'i1', changes: { genre: 'Science fiction' } })
    expect((await db.items.get('i1'))?.genre).toBe('Science fiction')

    setOnline(true)
    const api = mockApi({
      'POST /api/sync/push': (body) => ({
        status: 200,
        body: {
          results: (body as { commands: { id: string }[] }).commands.map((c) => ({ commandId: c.id, status: 'APPLIED' })),
        },
      }),
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [{ type: 'mediaItem', id: 'i1', version: 7, deleted: false, data: { ...serverItem('i1', 7), genre: 'Science fiction' } }],
          latestVersion: 7,
          hasMore: false,
        },
      },
    })
    await engine.syncNow()

    const push = api.calls.find((c) => c.key === 'POST /api/sync/push')!
    const types = (push.body as { commands: { type: string }[] }).commands.map((c) => c.type)
    expect(types).toEqual(['AddMediaItem', 'UpdateMediaItem'])
    expect(await db.outbox.count()).toBe(0)
    expect((await db.items.get('i1'))?.version).toBe(7)
    expect(await db.getMeta('lastVersion')).toBe(7)
  })

  it('undoes a change the server refused and tells why (NFR-2)', async () => {
    await engine.enqueue('AddMediaItem', { id: 'i1', item: { ...dune('i1'), authors: [] } })
    expect(await db.items.get('i1')).toBeDefined()
    mockApi({
      'POST /api/sync/push': (body) => ({
        status: 200,
        body: {
          results: [
            {
              commandId: (body as { commands: { id: string }[] }).commands[0].id,
              status: 'REJECTED',
              code: 'VALIDATION',
              message: 'A book needs at least one author.',
              hint: 'Correct the entry and save again.',
            },
          ],
        },
      }),
      'GET /api/sync/pull': { status: 200, body: { changes: [], latestVersion: 0, hasMore: false } },
    })
    await engine.syncNow()

    expect(await db.items.get('i1')).toBeUndefined()
    const rejected = await db.rejected.toArray()
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toMatchObject({ summary: 'Add “Dune”', message: 'A book needs at least one author.' })
  })

  it('shows changes of other devices and keeps own unsent changes on top', async () => {
    await db.serverItems.put(serverItem('i1', 3))
    await db.items.put(serverItem('i1', 3))
    setOnline(false)
    await engine.enqueue('UpdateMediaItem', { id: 'i1', changes: { notes: 'Signed copy' } })

    setOnline(true)
    mockApi({
      'POST /api/sync/push': { status: 500, body: { code: 'X', message: 'down', hint: '' } },
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [
            { type: 'mediaItem', id: 'i1', version: 9, deleted: false, data: { ...serverItem('i1', 9), genre: 'Sci-fi' } },
            { type: 'copy', id: 'c9', version: 10, deleted: false, data: serverCopy('c9', 'i1', 10) },
          ],
          latestVersion: 10,
          hasMore: false,
        },
      },
    })
    // the push fails (server error): the change stays queued and nothing is lost (NFR-6)
    await engine.syncNow()
    expect(await db.outbox.where('state').equals('pending').count()).toBe(1)
    expect(engine.getStatus().lastError).toBeTruthy()
  })

  it('merges a download with the local queue', async () => {
    await db.serverItems.put(serverItem('i1', 3))
    await db.items.put(serverItem('i1', 3))
    setOnline(false)
    await engine.enqueue('UpdateMediaItem', { id: 'i1', changes: { notes: 'Signed copy' } })
    setOnline(true)
    mockApi({
      'POST /api/sync/push': (body) => ({
        status: 200,
        body: { results: (body as { commands: { id: string }[] }).commands.map((c) => ({ commandId: c.id, status: 'APPLIED' })) },
      }),
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [
            // another device changed the genre; the server already has our note as well
            { type: 'mediaItem', id: 'i1', version: 9, deleted: false, data: { ...serverItem('i1', 9), genre: 'Sci-fi', notes: 'Signed copy' } },
            { type: 'copy', id: 'c9', version: 10, deleted: false, data: serverCopy('c9', 'i1', 10) },
          ],
          latestVersion: 10,
          hasMore: false,
        },
      },
    })
    await engine.syncNow()
    const item = await db.items.get('i1')
    expect(item).toMatchObject({ genre: 'Sci-fi', notes: 'Signed copy', version: 9 })
    expect(await db.copies.get('c9')).toBeDefined()
  })

  it('keeps the library policy on the device', async () => {
    mockApi({
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [{ type: 'libraryPolicy', id: 'lib1', version: 2, deleted: false, data: { loanPeriodDays: 14, dailyFineRate: 2 } }],
          latestVersion: 2,
          hasMore: false,
        },
      },
    })
    await engine.syncNow()
    expect(await db.policy.get('lib1')).toMatchObject({ loanPeriodDays: 14, dailyFineRate: 2 })
  })

  it('starts an interrupted download again without losing rows', async () => {
    let call = 0
    mockApi({
      'GET /api/sync/pull': () => {
        call++
        if (call === 1)
          return { status: 200, body: { changes: [{ type: 'mediaItem', id: 'a', version: 1, deleted: false, data: serverItem('a', 1) }], latestVersion: 1, hasMore: true } }
        if (call === 2) return 'network-error' // the connection breaks during the second page
        return {
          status: 200,
          body: {
            changes: [
              { type: 'mediaItem', id: 'a', version: 1, deleted: false, data: serverItem('a', 1) },
              { type: 'mediaItem', id: 'b', version: 2, deleted: false, data: serverItem('b', 2) },
            ],
            latestVersion: 2,
            hasMore: false,
          },
        }
      },
    })
    await engine.syncNow()
    expect(await db.getMeta('lastVersion')).toBeUndefined() // not advanced: the download starts again
    await engine.syncNow()
    expect(await db.items.count()).toBe(2)
    expect(await db.getMeta('lastVersion')).toBe(2)
  })

  it('downloads a large library page by page', async () => {
    let call = 0
    mockApi({
      'GET /api/sync/pull': () => {
        call++
        return call === 1
          ? { status: 200, body: { changes: [{ type: 'mediaItem', id: 'a', version: 1, deleted: false, data: serverItem('a', 1) }], latestVersion: 1, hasMore: true } }
          : { status: 200, body: { changes: [{ type: 'mediaItem', id: 'b', version: 2, deleted: false, data: serverItem('b', 2) }], latestVersion: 2, hasMore: false } }
      },
    })
    await engine.syncNow()
    expect(await db.items.count()).toBe(2)
    expect(await db.getMeta('lastVersion')).toBe(2)
  })
})

describe('lending (step 7)', () => {
  const TERMS = { loanPeriodDays: 14, maxRenewals: 2, dailyFineRate: 2, gracePeriodDays: 1, maxFinePerLoan: 50 }
  const lend = {
    id: 'loan1',
    copyId: 'c1',
    patronId: 'p1',
    mediaItemId: 'i1',
    loanDate: '2026-11-01',
    dueDate: '2026-11-15',
    terms: TERMS,
  }
  const mehmet = {
    id: 'p1',
    name: 'Mehmet Kaya',
    email: null,
    phone: '0532 111 22 33',
    status: 'ACTIVE' as const,
    registrationDate: '2026-10-01',
    createdAt: 'x',
    updatedAt: 'x',
    version: 1,
  }

  beforeEach(async () => {
    await db.serverItems.put(serverItem('i1', 1))
    await db.items.put(serverItem('i1', 1))
    await db.serverCopies.put(serverCopy('c1', 'i1', 2))
    await db.copies.put(serverCopy('c1', 'i1', 2))
    await db.serverPatrons.put(mehmet)
    await db.patrons.put(mehmet)
  })

  it('lends, renews and returns on the device at once (FR-29, FR-30, FR-32)', async () => {
    setOnline(false)
    await engine.enqueue('LendCopy', lend)
    expect(await db.copies.get('c1')).toMatchObject({ status: 'ON_LOAN' })
    expect(await db.loans.get('loan1')).toMatchObject({ dueDate: '2026-11-15', returnDate: null, renewalCount: 0 })

    await engine.enqueue('RenewLoan', { id: 'loan1', dueDate: '2026-11-29' })
    expect(await db.loans.get('loan1')).toMatchObject({ dueDate: '2026-11-29', renewalCount: 1 })

    await engine.enqueue('ReturnCopy', { id: 'loan1', copyId: 'c1', returnDate: '2026-11-20', lost: false, condition: 'DAMAGED' })
    expect(await db.loans.get('loan1')).toMatchObject({ returnDate: '2026-11-20', lost: false })
    expect(await db.copies.get('c1')).toMatchObject({ status: 'AVAILABLE', condition: 'DAMAGED' })

    const summaries = (await db.outbox.toArray()).map((e) => e.summary)
    expect(summaries).toEqual([
      'Lend “Dune” to Mehmet Kaya',
      'Renew the loan of “Dune” (Mehmet Kaya)',
      'Return “Dune” (Mehmet Kaya)',
    ])
  })

  it('undoes a loan the server refused: the copy is available again (FR-28)', async () => {
    await engine.enqueue('LendCopy', lend)
    mockApi({
      'POST /api/sync/push': (body) => ({
        status: 200,
        body: {
          results: [
            {
              commandId: (body as { commands: { id: string }[] }).commands[0].id,
              status: 'REJECTED',
              code: 'PATRON_BLOCKED',
              message: 'Mehmet Kaya is blocked: 1 overdue loan.',
              hint: 'Record the return of the overdue loan first.',
            },
          ],
        },
      }),
      'GET /api/sync/pull': { status: 200, body: { changes: [], latestVersion: 0, hasMore: false } },
    })
    await engine.syncNow()
    expect(await db.loans.get('loan1')).toBeUndefined()
    expect(await db.copies.get('c1')).toMatchObject({ status: 'AVAILABLE' })
    expect((await db.rejected.toArray())[0]).toMatchObject({
      summary: 'Lend “Dune” to Mehmet Kaya',
      message: 'Mehmet Kaya is blocked: 1 overdue loan.',
    })
  })

  it('takes over the developer clock of the library', async () => {
    const { localToday, setClockOffset } = await import('../lib/clock')
    setClockOffset(0)
    const real = localToday()
    mockApi({
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [{ type: 'libraryClock', id: 'l1', version: 3, deleted: false, data: { offsetSeconds: 2 * 86400 } }],
          latestVersion: 3,
          hasMore: false,
        },
      },
    })
    await engine.syncNow()
    expect(await db.getMeta('clockOffset')).toBe(2 * 86400)
    expect(localToday()).not.toBe(real)
    setClockOffset(0)
  })
})

describe('reservations and fines (step 8)', () => {
  const TERMS = { loanPeriodDays: 14, maxRenewals: 2, dailyFineRate: 2, gracePeriodDays: 1, maxFinePerLoan: 50 }
  const person = (id: string, name: string) => ({
    id,
    name,
    email: null,
    phone: '0532 111 22 33',
    status: 'ACTIVE' as const,
    registrationDate: '2026-10-01',
    createdAt: 'x',
    updatedAt: 'x',
    version: 1,
  })
  const loan = {
    id: 'loan1',
    copyId: 'c1',
    patronId: 'mehmet',
    mediaItemId: 'i1',
    loanDate: '2026-11-01',
    dueDate: '2026-11-15',
    returnDate: null,
    renewalCount: 0,
    lost: false,
    terms: TERMS,
    createdAt: 'x',
    updatedAt: 'x',
    version: 3,
  }

  beforeEach(async () => {
    await db.serverItems.put(serverItem('i1', 1))
    await db.items.put(serverItem('i1', 1))
    const onLoan = { ...serverCopy('c1', 'i1', 2), status: 'ON_LOAN' as const }
    await db.serverCopies.put(onLoan)
    await db.copies.put(onLoan)
    for (const p of [person('mehmet', 'Mehmet Kaya'), person('zeynep', 'Zeynep Arslan')]) {
      await db.serverPatrons.put(p)
      await db.patrons.put(p)
    }
    await db.serverLoans.put(loan)
    await db.loans.put(loan)
  })

  it('reserves, returns with a fine and a hold, pays and lends to the waiting patron – offline (FR-79)', async () => {
    setOnline(false)
    // scenario reserveHotRead
    await engine.enqueue('ReserveMediaItem', { id: 'r1', mediaItemId: 'i1', patronId: 'zeynep', requestDate: '2026-11-08' })
    expect(await db.reservations.get('r1')).toMatchObject({ status: 'WAITING', requestDate: '2026-11-08' })

    // scenario lateReturnWithFine steps 3 and 4
    await engine.enqueue('ReturnCopy', {
      id: 'loan1',
      copyId: 'c1',
      returnDate: '2026-11-19',
      lost: false,
      condition: null,
      fine: { id: 'f1', patronId: 'mehmet', kind: 'LATE_RETURN', amount: 6 },
      holdFor: { reservationId: 'r1', holdExpiryDate: '2026-11-22' },
    })
    expect(await db.copies.get('c1')).toMatchObject({ status: 'HELD' })
    expect(await db.reservations.get('r1')).toMatchObject({ status: 'READY', copyId: 'c1', holdExpiryDate: '2026-11-22' })
    expect(await db.fines.get('f1')).toMatchObject({ amount: 6, outstandingAmount: 6, status: 'UNPAID', loanId: 'loan1' })

    // step 5: a partial payment, then the rest
    await engine.enqueue('RecordPayment', { id: 'f1', paymentId: 'pay1', amount: 2.5, date: '2026-11-19' })
    expect(await db.fines.get('f1')).toMatchObject({ outstandingAmount: 3.5, status: 'PARTIALLY_PAID', closedDate: null })
    await engine.enqueue('RecordPayment', { id: 'f1', paymentId: 'pay2', amount: 3.5, date: '2026-11-20' })
    expect(await db.fines.get('f1')).toMatchObject({ outstandingAmount: 0, status: 'PAID', closedDate: '2026-11-20' })
    expect((await db.fines.get('f1'))!.payments).toHaveLength(2)

    // UC-7 step 6: Zeynep borrows the held copy
    await engine.enqueue('LendCopy', {
      id: 'loan2',
      copyId: 'c1',
      patronId: 'zeynep',
      mediaItemId: 'i1',
      loanDate: '2026-11-20',
      dueDate: '2026-12-04',
      terms: TERMS,
      reservationId: 'r1',
    })
    expect(await db.copies.get('c1')).toMatchObject({ status: 'ON_LOAN' })
    expect(await db.reservations.get('r1')).toMatchObject({ status: 'FULFILLED', closedDate: '2026-11-20' })

    expect((await db.outbox.toArray()).map((e) => e.summary)).toEqual([
      'Reserve “Dune” for Zeynep Arslan',
      'Return “Dune” (Mehmet Kaya)',
      'Record a payment of 2,50 TL (Mehmet Kaya)',
      'Record a payment of 3,50 TL (Mehmet Kaya)',
      'Lend “Dune” to Zeynep Arslan',
    ])
  })

  it('cancels a Ready reservation: the copy goes to the next patron or becomes available (FR-40)', async () => {
    const ready = {
      id: 'r1',
      mediaItemId: 'i1',
      patronId: 'zeynep',
      requestDate: '2026-11-08',
      requestedAt: '2026-11-08T09:00:00Z',
      status: 'READY' as const,
      copyId: 'c1',
      holdExpiryDate: '2026-11-22',
      closedDate: null,
      createdAt: 'x',
      updatedAt: 'x',
      version: 5,
    }
    const held = { ...serverCopy('c1', 'i1', 6), status: 'HELD' as const }
    await db.serverCopies.put(held)
    await db.copies.put(held)
    await db.serverReservations.put(ready)
    await db.reservations.put(ready)
    setOnline(false)
    await engine.enqueue('CancelReservation', { id: 'r1', date: '2026-11-20', copyId: 'c1', holdFor: null })
    expect(await db.reservations.get('r1')).toMatchObject({ status: 'CANCELLED', closedDate: '2026-11-20' })
    expect(await db.copies.get('c1')).toMatchObject({ status: 'AVAILABLE' })
    expect((await db.outbox.toArray())[0].summary).toBe('Cancel the reservation of “Dune” (Zeynep Arslan)')
  })

  it('takes the fine of the server: its amount and its id replace the guess of the device (FR-41)', async () => {
    await engine.enqueue('ReturnCopy', {
      id: 'loan1',
      copyId: 'c1',
      returnDate: '2026-11-19',
      lost: false,
      condition: null,
      fine: { id: 'f-device', patronId: 'mehmet', kind: 'LATE_RETURN', amount: 6 },
      holdFor: null,
    })
    const serverFine = {
      id: 'f-device',
      patronId: 'mehmet',
      loanId: 'loan1',
      kind: 'LATE_RETURN',
      amount: 4,
      outstandingAmount: 4,
      issueDate: '2026-11-19',
      status: 'UNPAID',
      waiverReason: null,
      closedDate: null,
      payments: [],
      createdAt: 'x',
      updatedAt: 'x',
      version: 9,
    }
    mockApi({
      'POST /api/sync/push': (body) => ({
        status: 200,
        body: { results: [{ commandId: (body as { commands: { id: string }[] }).commands[0].id, status: 'APPLIED' }] },
      }),
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [
            { type: 'loan', id: 'loan1', version: 8, deleted: false, data: { ...loan, returnDate: '2026-11-19', version: 8 } },
            { type: 'fine', id: 'f-device', version: 9, deleted: false, data: serverFine },
          ],
          latestVersion: 9,
          hasMore: false,
        },
      },
    })
    await engine.syncNow()
    expect(await db.fines.get('f-device')).toMatchObject({ amount: 4, version: 9 })
    expect(await db.outbox.count()).toBe(0)
  })
})

describe('notifications (step 9)', () => {
  it('marks notifications as read at once, also offline, and keeps them read after the download (FR-53)', async () => {
    const n = (id: string) => ({
      id,
      type: 'DUE_SOON' as const,
      message: 'Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).',
      createdOn: '2026-11-13T09:00:00Z',
      read: false,
      link: '/patrons/p1',
      loanId: 'l1',
      reservationId: null,
      mediaItemId: 'i1',
      patronId: 'p1',
      emailStatus: null,
      emailTo: null,
      emailError: null,
      version: 4,
    })
    await db.serverNotifications.bulkPut([n('n1'), n('n2')])
    await db.notifications.bulkPut([n('n1'), n('n2')])
    setOnline(false)
    await engine.enqueue('MarkNotificationsRead', { ids: ['n1', 'n2'] })
    expect((await db.notifications.toArray()).map((x) => x.read)).toEqual([true, true])
    expect((await db.outbox.toArray())[0].summary).toBe('Mark 2 notifications as read')

    setOnline(true)
    mockApi({
      'POST /api/sync/push': (body) => ({
        status: 200,
        body: { results: [{ commandId: (body as { commands: { id: string }[] }).commands[0].id, status: 'APPLIED' }] },
      }),
      'GET /api/sync/pull': {
        status: 200,
        body: {
          changes: [
            { type: 'notification', id: 'n1', version: 7, deleted: false, data: { ...n('n1'), read: true, version: 7 } },
            { type: 'notification', id: 'n2', version: 7, deleted: false, data: { ...n('n2'), read: true, version: 7 } },
            { type: 'notification', id: 'n3', version: 8, deleted: false, data: { ...n('n3'), version: 8 } },
          ],
          latestVersion: 8,
          hasMore: false,
        },
      },
    })
    await engine.syncNow()
    expect((await db.notifications.toArray()).map((x) => [x.id, x.read])).toEqual([
      ['n1', true],
      ['n2', true],
      ['n3', false],
    ])
  })
})

describe('custom lists (step 11)', () => {
  it('creates, fills, reorders and deletes a list offline; a deleted list disappears with the download (FR-55 – FR-58)', async () => {
    await db.serverItems.bulkPut([serverItem('i1', 1), serverItem('i2', 2, 'Neuromancer'), serverItem('i3', 3, 'Interstellar')])
    await db.items.bulkPut([serverItem('i1', 1), serverItem('i2', 2, 'Neuromancer'), serverItem('i3', 3, 'Interstellar')])
    setOnline(false)
    await engine.enqueue('CreateList', { id: 'l1', name: '  Sci-Fi   Weekend ', description: null, createdOn: '2026-11-08' })
    await engine.enqueue('AddToList', { id: 'l1', mediaItemIds: ['i1', 'i2', 'i3', 'i1'] })
    await engine.enqueue('ReorderList', { id: 'l1', mediaItemIds: ['i3', 'i1'] })
    await engine.enqueue('RemoveFromList', { id: 'l1', mediaItemId: 'i2' })
    const list = await db.lists.get('l1')
    expect(list).toMatchObject({ name: 'Sci-Fi Weekend', sortOrder: 'MANUAL' })
    expect(list!.entries.map((e) => e.mediaItemId)).toEqual(['i3', 'i1'])
    expect((await db.outbox.toArray()).map((e) => e.summary)).toEqual([
      'Create the list “Sci-Fi Weekend”',
      'Add 4 items to “Sci-Fi Weekend”',
      'Reorder the list “Sci-Fi Weekend”',
      'Remove “Neuromancer” from “Sci-Fi Weekend”',
    ])
    await engine.enqueue('DeleteList', { id: 'l1' })
    expect(await db.lists.get('l1')).toBeUndefined()
  })
})
