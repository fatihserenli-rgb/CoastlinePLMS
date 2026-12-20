import Dexie, { type EntityTable } from 'dexie'
import type { LibraryPolicy } from '../auth/types'
import type { Copy, CopyEvent, MediaItem } from '../catalog/types'
import type { Fine } from '../fines/types'
import type { CustomList } from '../lists/types'
import { setClockOffset } from '../lib/clock'
import type { Loan } from '../loans/types'
import type { AppNotification } from '../notifications/types'
import type { Patron } from '../patrons/types'
import type { Progress } from '../progress/types'
import type { Reservation } from '../reservations/types'
import type { CommandType } from './commands'

/**
 * A change made on this device and not yet confirmed by the server (the local queue of FR-79).
 * state "pending": still to be sent; "sent": accepted by the server, kept until the next download has brought
 * the server's version of the changed rows (so the screen does not flicker back in between).
 */
export interface OutboxEntry {
  seq?: number
  id: string
  type: CommandType
  payload: unknown
  createdAt: string
  state: 'pending' | 'sent'
  /** short text for the user, e.g. Add “Dune” */
  summary?: string
}

/** A change that the server refused; shown to the user with cause and next step. */
export interface RejectedChange {
  seq?: number
  commandId: string
  type: CommandType
  summary: string
  code: string
  message: string
  hint: string
  at: string
}

/** FR-81: a field that this device and another device changed differently. */
export interface EditConflictField {
  field: string
  mine: unknown
  theirs: unknown
}

/** FR-81: both versions, as the server answered (EDIT: fields of a row; LOAN: the same copy lent on two devices). */
export type ConflictDetails =
  | { kind: 'EDIT'; fields: EditConflictField[] }
  | {
      kind: 'LOAN'
      copy: string
      loanId: string
      patronId: string
      patronName: string
      loanDate: string
      dueDate: string
      myPatronName: string
    }

/**
 * A change of this device that conflicts with a change of another device (UC-23 4a). It is not applied; the screens
 * show the server's version until the librarian chooses (ConflictDialog).
 */
export interface ConflictEntry {
  seq?: number
  commandId: string
  type: CommandType
  payload: unknown
  /** when the change was made on this device */
  createdAt: string
  summary: string
  message: string
  details: ConflictDetails
  at: string
}

/** The rules of the library (FR-65), kept on the device so that they are known offline. id = library id */
export type StoredPolicy = LibraryPolicy & { id: string }

export interface MetaEntry {
  /** clockOffset: offset of the developer clock in seconds (step 7); epoch: grows with a restore (step 14) */
  key: 'lastVersion' | 'userId' | 'lastSyncedAt' | 'clockOffset' | 'epoch'
  value: string | number
}

/**
 * The local copy of the library on this device (IndexedDB, NFR-15).
 * - items / copies / patrons / policy / loans / reservations / fines / notifications / lists / progress: what the screens show = the server's version plus the local changes
 *   not yet confirmed
 * - serverItems / serverCopies / serverPatrons / serverPolicy / serverLoans / serverReservations / serverFines /
 *   serverNotifications / serverLists / serverProgress: the last version received from the server
 */
export class PlmsDatabase extends Dexie {
  items!: EntityTable<MediaItem, 'id'>
  copies!: EntityTable<Copy, 'id'>
  serverItems!: EntityTable<MediaItem, 'id'>
  serverCopies!: EntityTable<Copy, 'id'>
  outbox!: EntityTable<OutboxEntry, 'seq'>
  rejected!: EntityTable<RejectedChange, 'seq'>
  meta!: EntityTable<MetaEntry, 'key'>
  policy!: EntityTable<StoredPolicy, 'id'>
  copyEvents!: EntityTable<CopyEvent, 'id'>
  patrons!: EntityTable<Patron, 'id'>
  serverPatrons!: EntityTable<Patron, 'id'>
  serverPolicy!: EntityTable<StoredPolicy, 'id'>
  loans!: EntityTable<Loan, 'id'>
  serverLoans!: EntityTable<Loan, 'id'>
  reservations!: EntityTable<Reservation, 'id'>
  serverReservations!: EntityTable<Reservation, 'id'>
  fines!: EntityTable<Fine, 'id'>
  serverFines!: EntityTable<Fine, 'id'>
  notifications!: EntityTable<AppNotification, 'id'>
  serverNotifications!: EntityTable<AppNotification, 'id'>
  lists!: EntityTable<CustomList, 'id'>
  serverLists!: EntityTable<CustomList, 'id'>
  progress!: EntityTable<Progress, 'id'>
  conflicts!: EntityTable<ConflictEntry, 'seq'>
  serverProgress!: EntityTable<Progress, 'id'>

  constructor(name = 'plms') {
    super(name)
    this.version(1).stores({
      items: 'id, title, kind',
      copies: 'id, mediaItemId',
      serverItems: 'id',
      serverCopies: 'id',
      outbox: '++seq, &id, state',
      rejected: '++seq',
      meta: 'key',
    })
    // step 3: the library policy is synchronised as well
    this.version(2).stores({ policy: 'id' })
    // step 4: history of the copies
    this.version(3).stores({ copyEvents: 'id, copyId' })
    // step 6: patrons; the policy can be changed on the device, so the server's version is kept apart
    this.version(4)
      .stores({ patrons: 'id, name, status', serverPatrons: 'id', serverPolicy: 'id' })
      .upgrade(async (tx) => {
        await tx.table('serverPolicy').bulkPut(await tx.table('policy').toArray())
      })
    // step 7: loans
    this.version(5).stores({ loans: 'id, copyId, patronId, mediaItemId', serverLoans: 'id' })
    // step 8: reservations and fines
    this.version(6).stores({
      reservations: 'id, mediaItemId, patronId, status, copyId',
      serverReservations: 'id',
      fines: 'id, patronId, loanId, status',
      serverFines: 'id',
    })
    // step 9: the notification list (FR-53)
    this.version(7).stores({ notifications: 'id, createdOn, read', serverNotifications: 'id' })
    // step 11: custom lists (FR-55 – FR-58)
    this.version(8).stores({ lists: 'id, name', serverLists: 'id' })
    // step 12: progress of the media items (UC-15)
    this.version(9).stores({ progress: 'id, status', serverProgress: 'id' })
    // step 13: changes that conflict with changes of another device (FR-81)
    this.version(10).stores({ conflicts: '++seq, commandId' })
  }

  async getMeta<T extends string | number>(key: MetaEntry['key']): Promise<T | undefined> {
    return (await this.meta.get(key))?.value as T | undefined
  }

  setMeta(key: MetaEntry['key'], value: string | number) {
    return this.meta.put({ key, value })
  }

  /** Removes the local copy of the library from this device (FR-72). */
  async wipe() {
    await this.transaction('rw', this.tables, async () => {
      await Promise.all(this.tables.map((t) => t.clear()))
    })
    setClockOffset(0)
  }
}

export const db = new PlmsDatabase()
