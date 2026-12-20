import { now as libraryNow, setClockOffset } from '../lib/clock'
import { api, ApiError } from '../lib/http'
import {
  addAffected,
  affectedBy,
  describe,
  reduceCopy,
  reduceItem,
  reduceList,
  reduceFine,
  reduceNotification,
  reducePatron,
  reduceLoan,
  reducePolicy,
  reduceProgress,
  reduceReservation,
  EDIT_COMMANDS,
  type Affected,
  type AnyCommand,
  type CommandPayloads,
  type CommandType,
  type EntityKind,
  type Names,
} from './commands'
import type { Table } from 'dexie'
import type { ConflictDetails, OutboxEntry, PlmsDatabase } from './db'

/**
 * The kinds of synchronised rows that the device can change. For each: the type name in the sync protocol, the
 * table with the server's version, the table the screens read, and how a command changes a row. A new module
 * (loans, fines, lists, ...) adds one entry here.
 */
type RowTable = Table<{ id: string }, string>
/** The tables differ in their row type; the definitions treat them alike. */
const rows = (table: unknown) => table as RowTable

interface EntityDef {
  kind: EntityKind
  serverType: string
  server: (db: PlmsDatabase) => RowTable
  view: (db: PlmsDatabase) => RowTable
  reduce: (row: never, id: string, cmd: AnyCommand) => unknown
}

const ENTITIES: EntityDef[] = [
  {
    kind: 'items',
    serverType: 'mediaItem',
    server: (d) => rows(d.serverItems),
    view: (d) => rows(d.items),
    reduce: reduceItem,
  },
  {
    kind: 'copies',
    serverType: 'copy',
    server: (d) => rows(d.serverCopies),
    view: (d) => rows(d.copies),
    reduce: reduceCopy,
  },
  {
    kind: 'patrons',
    serverType: 'patron',
    server: (d) => rows(d.serverPatrons),
    view: (d) => rows(d.patrons),
    reduce: reducePatron,
  },
  {
    kind: 'policy',
    serverType: 'libraryPolicy',
    server: (d) => rows(d.serverPolicy),
    view: (d) => rows(d.policy),
    reduce: reducePolicy,
  },
  {
    kind: 'loans',
    serverType: 'loan',
    server: (d) => rows(d.serverLoans),
    view: (d) => rows(d.loans),
    reduce: reduceLoan,
  },
  {
    kind: 'reservations',
    serverType: 'reservation',
    server: (d) => rows(d.serverReservations),
    view: (d) => rows(d.reservations),
    reduce: reduceReservation,
  },
  {
    kind: 'fines',
    serverType: 'fine',
    server: (d) => rows(d.serverFines),
    view: (d) => rows(d.fines),
    reduce: reduceFine,
  },
  {
    kind: 'notifications',
    serverType: 'notification',
    server: (d) => rows(d.serverNotifications),
    view: (d) => rows(d.notifications),
    reduce: reduceNotification,
  },
  {
    kind: 'lists',
    serverType: 'customList',
    server: (d) => rows(d.serverLists),
    view: (d) => rows(d.lists),
    reduce: reduceList,
  },
  {
    kind: 'progress',
    serverType: 'progress',
    server: (d) => rows(d.serverProgress),
    view: (d) => rows(d.progress),
    reduce: reduceProgress,
  },
]

/** Control object SyncControl on the device (UC-23). */

export interface SyncStatus {
  online: boolean
  /** a synchronisation is running */
  syncing: boolean
  /** the live update stream to the server is open (FR-78) */
  live: boolean
  /** a large download is running (e.g. the first download of the library on a new device) */
  downloading: boolean
  lastSyncedAt: string | null
  lastError: string | null
}

interface CommandResult {
  commandId: string
  status: 'APPLIED' | 'REJECTED' | 'CONFLICT'
  code?: string
  message?: string
  hint?: string
  /** CONFLICT: both versions (FR-81) */
  details?: ConflictDetails | null
}

interface EntityChange {
  type: string
  id: string
  version: number
  deleted: boolean
  data: unknown
}

interface PullResult {
  changes: EntityChange[]
  latestVersion: number
  hasMore: boolean
  /** grows when the library is restored from a backup (FR-68): the local copy is downloaded again */
  epoch?: number
}

const PUSH_BATCH = 100
const PULL_PAGE = 1000 // the maximum of the server

export interface SyncEngineOptions {
  /** regular check in case a live update was missed */
  pollMs?: number
  /** wait this long after a local change before sending, so that quick changes go together */
  debounceMs?: number
  now?: () => Date
}

const toCommand = (e: OutboxEntry) => ({ type: e.type, payload: e.payload, createdAt: e.createdAt }) as AnyCommand

export class SyncEngine {
  private status: SyncStatus
  private readonly listeners = new Set<() => void>()
  private running: Promise<void> | null = null
  private again = false
  private started = false
  private debounceTimer: ReturnType<typeof setTimeout> | undefined
  private pollTimer: ReturnType<typeof setInterval> | undefined
  private stream: EventSource | null = null
  /** true when the stream does not work on this network and long polling is used instead */
  private useLongPoll = false
  private longPolling = false
  private streamCheck: ReturnType<typeof setTimeout> | undefined
  private readonly pollMs: number
  private readonly debounceMs: number
  private readonly now: () => Date
  /** when a change is made: the time of the library (developer clock included), sent with the command */
  private readonly changeTime: () => Date
  private readonly db: PlmsDatabase

  constructor(db: PlmsDatabase, options: SyncEngineOptions = {}) {
    this.db = db
    this.pollMs = options.pollMs ?? 30000
    this.debounceMs = options.debounceMs ?? 200
    this.now = options.now ?? (() => new Date())
    this.changeTime = options.now ?? libraryNow
    this.status = {
      online: navigator.onLine,
      syncing: false,
      live: false,
      downloading: false,
      lastSyncedAt: null,
      lastError: null,
    }
  }

  // ------------------------------------------------------------------ status (for useSyncExternalStore)

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getStatus = () => this.status

  private setStatus(change: Partial<SyncStatus>) {
    this.status = { ...this.status, ...change }
    this.listeners.forEach((l) => l())
  }

  // ------------------------------------------------------------------ local changes

  /**
   * Records a change made on this device: it is applied to the local data at once and put into the queue
   * (UC-23 step 1; offline: step 3). Returns the id of the command.
   */
  async enqueue<T extends CommandType>(
    type: T,
    given: CommandPayloads[T],
    options: { createdAt?: string } = {},
  ): Promise<string> {
    // the server dates the change with this time (e.g. a loan made offline keeps its loan date, FR-79)
    const createdAt = options.createdAt ?? this.changeTime().toISOString()
    const payload = await this.withBefore(type, given)
    const cmd = { type, payload, createdAt } as AnyCommand
    const id = crypto.randomUUID()
    const db = this.db
    const summary = describe(cmd, await this.namesFor(payload))
    await db.transaction('rw', [db.outbox, ...ENTITIES.flatMap((e) => [e.server(db), e.view(db)])], async () => {
      await db.outbox.add({
        id,
        type,
        payload,
        createdAt,
        state: 'pending',
        summary,
      })
      await this.recompute(affectedBy(cmd))
    })
    this.schedule(this.debounceMs)
    return id
  }

  /**
   * FR-81: an edit carries the values this device shows for the changed fields, a loan the version of the copy it
   * knew, so that the server can tell whether another device changed them in the meantime.
   */
  private async withBefore<T extends CommandType>(type: T, payload: CommandPayloads[T]): Promise<CommandPayloads[T]> {
    if (type === 'LendCopy') {
      // FR-81: a loan of the copy made on another device after this version is a conflict, not a refusal
      const p = payload as CommandPayloads['LendCopy']
      if (p.copyVersion !== undefined) return payload
      return { ...payload, copyVersion: (await this.db.serverCopies.get(p.copyId))?.version ?? null }
    }
    const kind = EDIT_COMMANDS[type]
    const p = payload as { id?: string; changes?: Record<string, unknown>; before?: unknown }
    if (!kind || !p.id || !p.changes || p.before) return payload
    const entity = ENTITIES.find((e) => e.kind === kind)!
    const row = (await entity.view(this.db).get(p.id)) as Record<string, unknown> | undefined
    if (!row) return payload
    const before = Object.fromEntries(Object.keys(p.changes).map((k) => [k, row[k] ?? null]))
    return { ...payload, before }
  }

  /**
   * Shown data = the server's version of a row + all queued changes of this device, in order.
   * Rows are read and written in bulk, so that downloading a large library stays fast.
   */
  private async recompute(affected: Affected) {
    const db = this.db
    const commands = (await db.outbox.orderBy('seq').toArray()).map(toCommand)
    for (const e of ENTITIES) {
      const ids = [...new Set(affected[e.kind] ?? [])]
      if (ids.length === 0) continue
      const serverRows = await e.server(db).bulkGet(ids)
      const rows: { id: string }[] = []
      const gone: string[] = []
      ids.forEach((id, i) => {
        let row: unknown = serverRows[i]
        for (const c of commands) row = e.reduce(row as never, id, c)
        if (row) rows.push(row as { id: string })
        else gone.push(id)
      })
      await e.view(db).bulkPut(rows)
      await e.view(db).bulkDelete(gone)
    }
  }

  /**
   * The title of the item and the name of the patron a command is about, for the description of a queued change.
   * A command names the item or the patron directly, or a loan, a reservation or a fine that names them.
   */
  private async namesFor(payload: unknown): Promise<Names> {
    const db = this.db
    const p = payload as { id?: string; mediaItemId?: string; patronId?: string; mediaItemIds?: string[] }
    const [byLoan, reservation, fine, list] = p.id
      ? await Promise.all([db.loans.get(p.id), db.reservations.get(p.id), db.fines.get(p.id), db.lists.get(p.id)])
      : []
    const loan = byLoan ?? (fine?.loanId ? await db.loans.get(fine.loanId) : undefined)
    const ref = loan ?? reservation
    const [item, patron] = await Promise.all([
      db.items.get(p.mediaItemId ?? p.mediaItemIds?.[0] ?? ref?.mediaItemId ?? p.id ?? ''),
      db.patrons.get(p.patronId ?? ref?.patronId ?? fine?.patronId ?? p.id ?? ''),
    ])
    return { title: item?.title, patron: patron?.name, list: list?.name }
  }

  // ------------------------------------------------------------------ synchronisation

  /** Sends the queued changes and fetches the changes of the other devices. */
  syncNow(): Promise<void> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = (async () => {
      do {
        this.again = false
        await this.runOnce()
      } while (this.again)
    })().finally(() => {
      this.running = null
    })
    return this.running
  }

  private schedule(delay: number) {
    clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => void this.syncNow(), delay)
  }

  private async runOnce() {
    if (!navigator.onLine) {
      this.setStatus({ online: false })
      return
    }
    this.setStatus({ syncing: true, online: true })
    try {
      await this.pushAll()
      await this.pullAll()
      const at = this.now().toISOString()
      await this.db.setMeta('lastSyncedAt', at)
      this.setStatus({ lastSyncedAt: at, lastError: null })
      if (this.started && (!this.stream || this.stream.readyState === EventSource.CLOSED)) this.openStream()
    } catch (e) {
      // network problems: the queue stays and is sent later (UC-23 4b)
      this.setStatus({ lastError: e instanceof Error ? e.message : String(e) })
      if (e instanceof ApiError && e.status === 401) this.stop()
    } finally {
      this.setStatus({ syncing: false, downloading: false })
    }
  }

  /** UC-23 step 4: queued changes in the order in which they were made (FR-80). */
  private async pushAll() {
    const db = this.db
    for (;;) {
      const batch = (await db.outbox.where('state').equals('pending').sortBy('seq')).slice(0, PUSH_BATCH)
      if (batch.length === 0) return
      const { results } = await api<{ results: CommandResult[] }>('/api/sync/push', {
        method: 'POST',
        body: {
          commands: batch.map((e) => ({
            id: e.id,
            type: e.type,
            payload: e.payload,
            createdAt: e.createdAt,
          })),
        },
      })
      await db.transaction('rw', db.tables, async () => {
        const affected: Affected = {}
        for (const r of results) {
          const entry = batch.find((e) => e.id === r.commandId)
          if (!entry) continue
          if (r.status === 'APPLIED') {
            await db.outbox.update(entry.seq!, { state: 'sent' })
          } else if (r.status === 'CONFLICT' && r.details) {
            // FR-81: not applied; the server's version is shown until the librarian chooses (ConflictDialog)
            await db.outbox.delete(entry.seq!)
            await db.conflicts.add({
              commandId: entry.id,
              type: entry.type,
              payload: entry.payload,
              createdAt: entry.createdAt,
              summary: entry.summary ?? entry.type,
              message: r.message ?? 'The change conflicts with a change made on another device.',
              details: r.details,
              at: this.now().toISOString(),
            })
            addAffected(affected, affectedBy(toCommand(entry)))
          } else {
            // refused by the server: the server's version is shown again, the user is told why
            await db.outbox.delete(entry.seq!)
            await db.rejected.add({
              commandId: entry.id,
              type: entry.type,
              summary: entry.summary ?? entry.type,
              code: r.code ?? 'REJECTED',
              message: r.message ?? 'The server did not accept the change.',
              hint: r.hint ?? '',
              at: this.now().toISOString(),
            })
            addAffected(affected, affectedBy(toCommand(entry)))
          }
        }
        await this.recompute(affected)
      })
      if (batch.length < PUSH_BATCH) return
    }
  }

  /**
   * UC-23 step 2: everything that changed on the server since the last download.
   * <p>
   * The pages are first stored as the server's version only; the shown data is updated once, with the last page.
   * Otherwise every page would make the screens recalculate the whole library (slow for large libraries). The
   * version reached is stored with the last page too: if the download is interrupted, it simply starts again.
   */
  private async pullAll() {
    const db = this.db
    let since = (await db.getMeta<number>('lastVersion')) ?? 0
    const affected: Affected = {}
    for (;;) {
      const page = await api<PullResult>(`/api/sync/pull?since=${since}&limit=${PULL_PAGE}`)
      if (page.epoch !== undefined) {
        const known = await db.getMeta<number>('epoch')
        if (known !== undefined && known !== page.epoch && since > 0) {
          // FR-68: the library was restored from a backup – everything is downloaded again
          await this.resetLibrary(affected)
          await db.setMeta('epoch', page.epoch)
          since = 0
          this.setStatus({ downloading: true })
          continue
        }
        if (known !== page.epoch) await db.setMeta('epoch', page.epoch)
      }
      if (page.hasMore) this.setStatus({ downloading: true })
      await db.transaction('rw', db.tables, async () => {
        // every row appears at most once per page (in its newest version), so bulk writes keep the result
        const byType = (type: string) => page.changes.filter((c) => c.type === type)
        const store = async (table: RowTable, changes: EntityChange[]) => {
          // the id of the change is the id of the row (the policy is sent without one in its data)
          await table.bulkPut(changes.filter((c) => !c.deleted).map((c) => ({ ...(c.data as object), id: c.id })))
          await table.bulkDelete(changes.filter((c) => c.deleted).map((c) => c.id))
        }
        for (const e of ENTITIES) {
          const changes = byType(e.serverType)
          await store(e.server(db), changes)
          addAffected(affected, { [e.kind]: changes.map((c) => c.id) })
        }
        await store(rows(db.copyEvents), byType('copyEvent'))
        // the developer clock of the library (step 7): the device computes "today" like the server
        const clock = byType('libraryClock').at(-1)
        if (clock) {
          const offset = Number((clock.data as { offsetSeconds: number }).offsetSeconds) || 0
          await db.setMeta('clockOffset', offset)
          setClockOffset(offset)
        }

        if (!page.hasMore) {
          // The server's version of every confirmed change has arrived: they are no longer needed.
          const sent = await db.outbox.where('state').equals('sent').toArray()
          for (const s of sent) addAffected(affected, affectedBy(toCommand(s)))
          await db.outbox.bulkDelete(sent.map((s) => s.seq!))
          await this.recompute(affected)
          await db.setMeta('lastVersion', page.latestVersion)
        }
      })
      since = page.latestVersion
      if (!page.hasMore) {
        this.setStatus({ downloading: false })
        return
      }
    }
  }

  /**
   * FR-68: the data of the library was replaced by a restore. The local copy is removed; the changes of this device
   * that were not sent yet stay in the queue and are shown again on top of the downloaded data.
   */
  private async resetLibrary(affected: Affected) {
    const db = this.db
    await db.transaction('rw', db.tables, async () => {
      for (const e of ENTITIES) {
        await e.server(db).clear()
        await e.view(db).clear()
      }
      await db.copyEvents.clear()
      await db.conflicts.clear()
      await db.outbox.where('state').equals('sent').delete()
      await db.setMeta('lastVersion', 0)
    })
    for (const e of await db.outbox.toArray()) addAffected(affected, affectedBy(toCommand(e)))
  }

  // ------------------------------------------------------------------ start / stop

  private readonly onOnline = () => {
    this.setStatus({ online: true })
    void this.syncNow()
  }

  private readonly onOffline = () => this.setStatus({ online: false, live: false })

  /** Long polling (fallback of the live stream): the server answers as soon as the library changes. */
  private async longPoll() {
    if (this.longPolling) return
    this.longPolling = true
    try {
      while (this.started && navigator.onLine) {
        try {
          const since = (await this.db.getMeta<number>('lastVersion')) ?? 0
          const r = await api<{ version: number }>(`/api/sync/wait?since=${since}`, {
            timeoutMs: 35000,
            quietUnauthorized: true,
          })
          if (!this.started) break
          this.setStatus({ live: true })
          if (r.version > since) await this.syncNow()
        } catch {
          this.setStatus({ live: false })
          await new Promise((resolve) => setTimeout(resolve, 3000))
        }
      }
    } finally {
      this.longPolling = false
    }
  }

  /** Starts the background synchronisation for the logged-in user. */
  start() {
    if (this.started) return
    this.started = true
    window.addEventListener('online', this.onOnline)
    window.addEventListener('offline', this.onOffline)
    void this.db.getMeta<string>('lastSyncedAt').then((at) => at && this.setStatus({ lastSyncedAt: at }))
    this.openStream()
    this.pollTimer = setInterval(() => void this.syncNow(), this.pollMs)
    void this.syncNow()
  }

  stop() {
    this.started = false
    window.removeEventListener('online', this.onOnline)
    window.removeEventListener('offline', this.onOffline)
    clearInterval(this.pollTimer)
    clearTimeout(this.debounceTimer)
    clearTimeout(this.streamCheck)
    this.stream?.close()
    this.stream = null
    this.setStatus({ live: false })
  }

  /**
   * Live updates (FR-78): the server says when the library has a new version. The server sends a first event at
   * once; if it does not arrive within 5 seconds, a proxy holds the stream back and long polling is used instead.
   */
  private openStream() {
    if (!navigator.onLine) return
    if (this.useLongPoll || typeof EventSource === 'undefined') {
      this.useLongPoll = true
      void this.longPoll()
      return
    }
    this.stream?.close()
    const es = new EventSource('/api/sync/stream')
    this.stream = es
    let received = false
    clearTimeout(this.streamCheck)
    this.streamCheck = setTimeout(() => {
      if (!received && this.stream === es) {
        es.close()
        this.stream = null
        this.useLongPoll = true
        void this.longPoll()
      }
    }, 5000)
    es.onerror = () => this.setStatus({ live: es.readyState === EventSource.OPEN && received })
    es.addEventListener('changed', (ev) => {
      received = true
      this.setStatus({ live: true })
      void (async () => {
        const version = Number(JSON.parse((ev as MessageEvent<string>).data).version)
        const have = (await this.db.getMeta<number>('lastVersion')) ?? 0
        if (version > have) this.schedule(0)
      })()
    })
  }
}
