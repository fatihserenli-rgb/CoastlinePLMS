/**
 * The changes a device can make (server: CatalogCommands, PatronCommands, LibraryCommands, LoanCommands,
 * ReservationCommands, FineCommands, ListSync, ProgressSync) and how they change the local data. The same command is applied on the device at
 * once (so it works offline) and later on the server.
 */
import type { LibraryPolicy } from '../auth/types'
import type { Condition, Copy, CopyData, MediaItem, MediaItemData } from '../catalog/types'
import { localToday } from '../catalog/rules'
import { afterPayment } from '../fines/fineRules'
import { cleanName, reorder } from '../lists/listRules'
import type { Fine, FineKind } from '../fines/types'
import { formatAmount } from '../lib/format'
import type { CustomList, ListSort } from '../lists/types'
import type { Loan, LoanTerms } from '../loans/types'
import type { AppNotification } from '../notifications/types'
import type { Reservation } from '../reservations/types'
import type { Patron, PatronData } from '../patrons/types'
import { ERASED } from '../patrons/patronRules'
import { logSession, withoutSession } from '../progress/progressRules'
import type { Progress } from '../progress/types'
import type { StoredPolicy } from './db'

// ------------------------------------------------------------------ catalog

export interface AddMediaItem {
  id: string
  item: MediaItemData
  firstCopy?: { id: string } & CopyData
}
/**
 * FR-81: {@code before} holds the values the device showed for the changed fields; the engine adds it. A field that
 * another device changed differently in the meantime is a conflict.
 */
export interface UpdateMediaItem {
  id: string
  changes: Partial<MediaItemData>
  before?: Record<string, unknown>
}
export interface AddCopy {
  id: string
  mediaItemId: string
  shelfLocation: string | null
  condition: Condition
  acquisitionDate: string | null
}
export interface UpdateCopy {
  id: string
  changes: Partial<CopyData>
  before?: Record<string, unknown>
}

/** FR-16: the device sends the ids of the copies (and lists) it knows, so that they disappear at once. */
export interface RemoveMediaItem {
  id: string
  copyIds: string[]
  listIds?: string[]
}
export interface ById {
  id: string
}

// ------------------------------------------------------------------ patrons (UC-2) and policy (UC-18)

export type AddPatron = { id: string } & PatronData
export interface UpdatePatron {
  id: string
  changes: Partial<PatronData>
  before?: Record<string, unknown>
}
/** id = the library; the server always changes the policy of the library of the user */
export interface UpdatePolicy {
  id: string
  changes: Partial<LibraryPolicy>
  before?: Record<string, unknown>
}

// ------------------------------------------------------------------ lending (UC-7, UC-8, UC-10)

/**
 * The hold the device expects when a copy becomes free (FR-31, FR-38): the first waiting reservation becomes Ready
 * until this date. The server decides itself from its queue; its version then replaces the one of the device.
 */
export interface NextHold {
  reservationId: string
  holdExpiryDate: string
}

/**
 * The device computes the dates and copies the policy itself, so that the loan is shown at once (also offline). The
 * server ignores these values and computes them with its own clock and policy (FR-27); its version then replaces
 * the one of the device.
 */
export interface LendCopy {
  id: string
  copyId: string
  patronId: string
  mediaItemId: string
  loanDate: string
  dueDate: string
  terms: LoanTerms
  /** UC-7 step 6: the reservation of the patron for the item that is fulfilled */
  reservationId?: string | null
  /** FR-81: the version of the copy this device knew (the engine adds it); a later loan elsewhere is a conflict */
  copyVersion?: number | null
  /** FR-81 "keep this device's loan": the loan of another device for the same copy, which is cancelled */
  replaceLoanId?: string | null
}
export interface ReturnCopy {
  id: string
  copyId: string
  returnDate: string
  /** UC-8 1a */
  lost: boolean
  /** UC-8 step 2: the condition of the copy when it comes back (null: unchanged) */
  condition: Condition | null
  /**
   * UC-9: the late fine computed on the device, or the replacement fine entered by the librarian (FR-45). The server
   * uses the id (and the amount of a replacement fine) and computes the late fine itself.
   */
  fine?: { id: string; patronId: string; kind: FineKind; amount: number } | null
  /** UC-8 step 5 */
  holdFor?: NextHold | null
}
/** Decision 7: a lost copy that is found again is held for the first waiting patron. */
export interface MarkCopyFound {
  id: string
  holdFor?: NextHold | null
}

// ------------------------------------------------------------------ reservations (UC-11)

export interface ReserveMediaItem {
  id: string
  mediaItemId: string
  patronId: string
  requestDate: string
}
export interface CancelReservation {
  id: string
  date: string
  /** a Ready reservation: its held copy goes to the next patron (holdFor) or becomes Available */
  copyId?: string | null
  holdFor?: NextHold | null
}

// ------------------------------------------------------------------ custom lists (UC-14)

export interface CreateList {
  id: string
  name: string
  description: string | null
  createdOn: string
}
export interface UpdateList {
  id: string
  changes: { name?: string; description?: string | null; sortOrder?: ListSort }
}
export interface ListItems {
  /** the list */
  id: string
  mediaItemIds: string[]
}
export interface ListItem {
  id: string
  mediaItemId: string
}

// ------------------------------------------------------------------ progress (UC-15)

/**
 * FR-59, FR-60: id = the media item. The device adds the total it knows (the page count or runtime), so that the
 * session is counted at once (also offline); the server counts with its own total.
 */
export interface LogSession {
  id: string
  sessionId: string
  date: string
  amount: number
  sections: string | null
  durationMinutes: number | null
  total: number
}
export interface DeleteSession {
  id: string
  sessionId: string
  total: number | null
}
/** UC-15 4a; date = today (the start of the new reading) */
export interface RestartProgress {
  id: string
  date: string
}
/** FR-63 */
export interface ReviewItem {
  id: string
  review: string | null
}

// ------------------------------------------------------------------ notifications (FR-53)

export interface MarkNotificationsRead {
  ids: string[]
}

// ------------------------------------------------------------------ fines (UC-12)

export interface RecordPayment {
  /** the fine */
  id: string
  paymentId: string
  amount: number
  date: string
}
export interface WaiveFine {
  id: string
  reason: string
  date: string
}
export interface RenewLoan {
  id: string
  /** the new due date computed on the device */
  dueDate: string
}

export interface CommandPayloads {
  AddMediaItem: AddMediaItem
  UpdateMediaItem: UpdateMediaItem
  RemoveMediaItem: RemoveMediaItem
  AddCopy: AddCopy
  UpdateCopy: UpdateCopy
  RemoveCopy: ById
  MarkCopyLost: ById
  MarkCopyFound: MarkCopyFound
  AddPatron: AddPatron
  UpdatePatron: UpdatePatron
  DeactivatePatron: ById
  ErasePatron: ById
  ReactivatePatron: ById
  UpdatePolicy: UpdatePolicy
  LendCopy: LendCopy
  ReturnCopy: ReturnCopy
  RenewLoan: RenewLoan
  ReserveMediaItem: ReserveMediaItem
  CancelReservation: CancelReservation
  RecordPayment: RecordPayment
  WaiveFine: WaiveFine
  MarkNotificationsRead: MarkNotificationsRead
  CreateList: CreateList
  UpdateList: UpdateList
  DeleteList: ById
  AddToList: ListItems
  RemoveFromList: ListItem
  ReorderList: ListItems
  LogSession: LogSession
  DeleteSession: DeleteSession
  RestartProgress: RestartProgress
  ReviewItem: ReviewItem
}
export type CommandType = keyof CommandPayloads

export type AnyCommand = {
  [T in CommandType]: { type: T; payload: CommandPayloads[T]; createdAt: string }
}[CommandType]

/** FR-81: the edits that are checked for conflicts, with the kind of row they change. */
export const EDIT_COMMANDS: Partial<Record<CommandType, EntityKind>> = {
  UpdateMediaItem: 'items',
  UpdateCopy: 'copies',
  UpdatePatron: 'patrons',
  UpdatePolicy: 'policy',
}

/** The kinds of synchronised rows that commands change (see ENTITIES in engine.ts). */
export type EntityKind =
  | 'items'
  | 'copies'
  | 'patrons'
  | 'policy'
  | 'loans'
  | 'reservations'
  | 'fines'
  | 'notifications'
  | 'lists'
  | 'progress'

/** The rows a command changes, per kind. */
export type Affected = Partial<Record<EntityKind, string[]>>

export function affectedBy(cmd: AnyCommand): Affected {
  switch (cmd.type) {
    case 'AddMediaItem':
      return { items: [cmd.payload.id], copies: cmd.payload.firstCopy ? [cmd.payload.firstCopy.id] : [] }
    case 'UpdateMediaItem':
      return { items: [cmd.payload.id] }
    case 'RemoveMediaItem':
      // FR-16: the item also leaves the lists (listIds: the lists the device knows it in)
      return { items: [cmd.payload.id], copies: cmd.payload.copyIds, lists: cmd.payload.listIds ?? [] }
    case 'AddCopy':
    case 'UpdateCopy':
    case 'RemoveCopy':
    case 'MarkCopyLost':
      return { copies: [cmd.payload.id] }
    case 'MarkCopyFound':
      return { copies: [cmd.payload.id], reservations: ids(cmd.payload.holdFor?.reservationId) }
    case 'AddPatron':
    case 'UpdatePatron':
    case 'DeactivatePatron':
    case 'ReactivatePatron':
    case 'ErasePatron':
      return { patrons: [cmd.payload.id] }
    case 'UpdatePolicy':
      return { policy: [cmd.payload.id] }
    case 'LendCopy':
      return {
        loans: [cmd.payload.id, ...ids(cmd.payload.replaceLoanId)],
        copies: [cmd.payload.copyId],
        reservations: ids(cmd.payload.reservationId),
      }
    case 'ReturnCopy':
      return {
        loans: [cmd.payload.id],
        copies: [cmd.payload.copyId],
        reservations: ids(cmd.payload.holdFor?.reservationId),
        fines: ids(cmd.payload.fine?.id),
      }
    case 'RenewLoan':
      return { loans: [cmd.payload.id] }
    case 'ReserveMediaItem':
      return { reservations: [cmd.payload.id] }
    case 'CancelReservation':
      return {
        reservations: [cmd.payload.id, ...ids(cmd.payload.holdFor?.reservationId)],
        copies: ids(cmd.payload.copyId),
      }
    case 'RecordPayment':
    case 'WaiveFine':
      return { fines: [cmd.payload.id] }
    case 'MarkNotificationsRead':
      return { notifications: cmd.payload.ids }
    case 'CreateList':
    case 'UpdateList':
    case 'DeleteList':
    case 'AddToList':
    case 'RemoveFromList':
    case 'ReorderList':
      return { lists: [cmd.payload.id] }
    case 'LogSession':
    case 'DeleteSession':
    case 'RestartProgress':
    case 'ReviewItem':
      return { progress: [cmd.payload.id] }
  }
}

const ids = (...values: (string | null | undefined)[]) => values.filter((v): v is string => !!v)

/** Adds the rows of {@code more} to {@code into}. */
export function addAffected(into: Affected, more: Affected) {
  for (const [kind, ids] of Object.entries(more) as [EntityKind, string[]][]) {
    ;(into[kind] ??= []).push(...ids)
  }
}

// ------------------------------------------------------------------ reducers: a row after the command

/** A media item after the command (undefined: does not exist). */
export function reduceItem(item: MediaItem | undefined, id: string, cmd: AnyCommand): MediaItem | undefined {
  switch (cmd.type) {
    case 'AddMediaItem':
      if (cmd.payload.id !== id || item) return item // already known: the server's version wins
      return { ...cmd.payload.item, id, createdAt: cmd.createdAt, updatedAt: cmd.createdAt, version: 0 }
    case 'UpdateMediaItem':
      if (cmd.payload.id !== id || !item) return item
      return { ...item, ...cmd.payload.changes, kind: item.kind, updatedAt: cmd.createdAt }
    case 'RemoveMediaItem':
      return cmd.payload.id === id ? undefined : item
    default:
      return item
  }
}

/** A copy after the command (undefined: does not exist). */
export function reduceCopy(copy: Copy | undefined, id: string, cmd: AnyCommand): Copy | undefined {
  switch (cmd.type) {
    case 'AddMediaItem': {
      const first = cmd.payload.firstCopy
      if (!first || first.id !== id || copy) return copy
      return newCopy(first.id, cmd.payload.id, first, cmd.createdAt)
    }
    case 'AddCopy':
      if (cmd.payload.id !== id || copy) return copy
      return newCopy(id, cmd.payload.mediaItemId, cmd.payload, cmd.createdAt)
    case 'UpdateCopy':
      if (cmd.payload.id !== id || !copy) return copy
      return { ...copy, ...cmd.payload.changes, updatedAt: cmd.createdAt }
    case 'RemoveMediaItem':
      return cmd.payload.copyIds.includes(id) ? undefined : copy
    case 'RemoveCopy':
      return cmd.payload.id === id ? undefined : copy
    case 'MarkCopyLost':
      if (cmd.payload.id !== id || !copy || copy.status !== 'AVAILABLE') return copy
      return { ...copy, status: 'LOST', updatedAt: cmd.createdAt }
    case 'MarkCopyFound':
      if (cmd.payload.id !== id || !copy || copy.status !== 'LOST') return copy
      return { ...copy, status: cmd.payload.holdFor ? 'HELD' : 'AVAILABLE', updatedAt: cmd.createdAt }
    case 'LendCopy': // FR-29
      if (cmd.payload.copyId !== id || !copy || (copy.status !== 'AVAILABLE' && copy.status !== 'HELD')) return copy
      return { ...copy, status: 'ON_LOAN', updatedAt: cmd.createdAt }
    case 'ReturnCopy': {
      // FR-31: Held for the first waiting patron, otherwise Available; FR-34
      if (cmd.payload.copyId !== id || !copy || copy.status !== 'ON_LOAN') return copy
      const { lost, condition, holdFor } = cmd.payload
      const status = lost ? 'LOST' : holdFor ? 'HELD' : 'AVAILABLE'
      return { ...copy, status, condition: condition ?? copy.condition, updatedAt: cmd.createdAt }
    }
    case 'CancelReservation':
      // FR-40: the held copy goes to the next patron or becomes Available
      if (cmd.payload.copyId !== id || !copy || copy.status !== 'HELD') return copy
      return { ...copy, status: cmd.payload.holdFor ? 'HELD' : 'AVAILABLE', updatedAt: cmd.createdAt }
    default:
      return copy
  }
}

function newCopy(id: string, mediaItemId: string, d: CopyData, at: string): Copy {
  return {
    id,
    mediaItemId,
    shelfLocation: d.shelfLocation,
    condition: d.condition,
    acquisitionDate: d.acquisitionDate,
    status: 'AVAILABLE', // FR-12
    createdAt: at,
    updatedAt: at,
    version: 0,
  }
}

/** A patron after the command (undefined: does not exist). */
export function reducePatron(patron: Patron | undefined, id: string, cmd: AnyCommand): Patron | undefined {
  if (!('id' in cmd.payload) || cmd.payload.id !== id) return patron
  switch (cmd.type) {
    case 'AddPatron': {
      if (patron) return patron
      const { name, email, phone } = cmd.payload
      return {
        id,
        name,
        email: email ? email.trim().toLowerCase() : null,
        phone,
        status: 'ACTIVE', // FR-4
        registrationDate: localToday(),
        createdAt: cmd.createdAt,
        updatedAt: cmd.createdAt,
        version: 0,
      }
    }
    case 'UpdatePatron':
      return patron && { ...patron, ...cmd.payload.changes, updatedAt: cmd.createdAt }
    case 'DeactivatePatron':
      return patron && { ...patron, status: 'DEACTIVATED', updatedAt: cmd.createdAt }
    case 'ReactivatePatron':
      return patron && { ...patron, status: 'ACTIVE', updatedAt: cmd.createdAt }
    case 'ErasePatron': // NFR-26: the texts that name the patron are changed by the server
      return patron && { ...patron, ...ERASED, status: 'DEACTIVATED', updatedAt: cmd.createdAt }
    default:
      return patron
  }
}

/** A loan after the command (undefined: does not exist). */
export function reduceLoan(loan: Loan | undefined, id: string, cmd: AnyCommand): Loan | undefined {
  switch (cmd.type) {
    case 'LendCopy': {
      if (cmd.payload.id !== id || loan) return loan
      const { copyId, patronId, mediaItemId, loanDate, dueDate, terms } = cmd.payload
      return {
        id,
        copyId,
        patronId,
        mediaItemId,
        loanDate,
        dueDate,
        returnDate: null,
        renewalCount: 0,
        lost: false,
        terms,
        createdAt: cmd.createdAt,
        updatedAt: cmd.createdAt,
        version: 0,
      }
    }
    case 'ReturnCopy':
      if (cmd.payload.id !== id || !loan || loan.returnDate) return loan
      return { ...loan, returnDate: cmd.payload.returnDate, lost: cmd.payload.lost, updatedAt: cmd.createdAt }
    case 'RenewLoan':
      if (cmd.payload.id !== id || !loan || loan.returnDate) return loan
      return { ...loan, dueDate: cmd.payload.dueDate, renewalCount: loan.renewalCount + 1, updatedAt: cmd.createdAt }
    default:
      return loan
  }
}

/** A reservation after the command (undefined: does not exist). */
export function reduceReservation(r: Reservation | undefined, id: string, cmd: AnyCommand): Reservation | undefined {
  const ready = (hold: NextHold | null | undefined, copyId: string): Reservation | undefined =>
    r && hold?.reservationId === id && r.status === 'WAITING'
      ? { ...r, status: 'READY', copyId, holdExpiryDate: hold.holdExpiryDate, updatedAt: cmd.createdAt }
      : r
  switch (cmd.type) {
    case 'ReserveMediaItem': {
      if (cmd.payload.id !== id || r) return r
      const { mediaItemId, patronId, requestDate } = cmd.payload
      return {
        id,
        mediaItemId,
        patronId,
        requestDate,
        requestedAt: cmd.createdAt,
        status: 'WAITING', // FR-36
        copyId: null,
        holdExpiryDate: null,
        closedDate: null,
        createdAt: cmd.createdAt,
        updatedAt: cmd.createdAt,
        version: 0,
      }
    }
    case 'CancelReservation':
      if (cmd.payload.id === id) {
        if (!r || (r.status !== 'WAITING' && r.status !== 'READY')) return r
        return { ...r, status: 'CANCELLED', closedDate: cmd.payload.date, updatedAt: cmd.createdAt }
      }
      return ready(cmd.payload.holdFor, cmd.payload.copyId ?? '')
    case 'LendCopy': // UC-7 step 6
      if (cmd.payload.reservationId !== id || !r || (r.status !== 'WAITING' && r.status !== 'READY')) return r
      return { ...r, status: 'FULFILLED', closedDate: cmd.payload.loanDate, updatedAt: cmd.createdAt }
    case 'ReturnCopy':
      return cmd.payload.lost ? r : ready(cmd.payload.holdFor, cmd.payload.copyId)
    case 'MarkCopyFound':
      return ready(cmd.payload.holdFor, cmd.payload.id)
    default:
      return r
  }
}

/** A fine after the command (undefined: does not exist). */
export function reduceFine(fine: Fine | undefined, id: string, cmd: AnyCommand): Fine | undefined {
  const open = fine && (fine.status === 'UNPAID' || fine.status === 'PARTIALLY_PAID')
  switch (cmd.type) {
    case 'ReturnCopy': {
      // UC-9 (late fine) or FR-45 (replacement fine)
      const f = cmd.payload.fine
      if (!f || f.id !== id || fine) return fine
      return {
        id,
        patronId: f.patronId,
        loanId: cmd.payload.id,
        kind: f.kind,
        amount: f.amount,
        outstandingAmount: f.amount,
        issueDate: cmd.payload.returnDate,
        status: 'UNPAID',
        waiverReason: null,
        closedDate: null,
        payments: [],
        createdAt: cmd.createdAt,
        updatedAt: cmd.createdAt,
        version: 0,
      }
    }
    case 'RecordPayment': {
      // FR-42
      if (cmd.payload.id !== id || !fine || !open) return fine
      const { paymentId, amount, date } = cmd.payload
      const after = afterPayment(fine, amount)
      return {
        ...fine,
        ...after,
        closedDate: after.status === 'PAID' ? date : null,
        payments: [...fine.payments, { id: paymentId, date, amount }],
        updatedAt: cmd.createdAt,
      }
    }
    case 'WaiveFine': // FR-43
      if (cmd.payload.id !== id || !fine || !open) return fine
      return {
        ...fine,
        status: 'WAIVED',
        waiverReason: cmd.payload.reason.trim(),
        closedDate: cmd.payload.date,
        updatedAt: cmd.createdAt,
      }
    default:
      return fine
  }
}

/** A notification after the command (FR-53: marked as read). */
export function reduceNotification(
  n: AppNotification | undefined,
  id: string,
  cmd: AnyCommand,
): AppNotification | undefined {
  if (cmd.type !== 'MarkNotificationsRead' || !n || !cmd.payload.ids.includes(id)) return n
  return { ...n, read: true }
}

/** A custom list after the command (undefined: does not exist or deleted). */
export function reduceList(list: CustomList | undefined, id: string, cmd: AnyCommand): CustomList | undefined {
  if (cmd.type === 'RemoveMediaItem') {
    if (!list || !(cmd.payload.listIds ?? []).includes(id)) return list
    return { ...list, entries: list.entries.filter((e) => e.mediaItemId !== cmd.payload.id) }
  }
  if (!('id' in cmd.payload) || cmd.payload.id !== id) return list
  switch (cmd.type) {
    case 'CreateList':
      if (list) return list
      return {
        id,
        name: cleanName(cmd.payload.name),
        description: cmd.payload.description?.trim() || null,
        sortOrder: 'MANUAL',
        createdOn: cmd.payload.createdOn,
        entries: [],
        createdAt: cmd.createdAt,
        updatedAt: cmd.createdAt,
        version: 0,
      }
    case 'UpdateList': {
      if (!list) return list
      const { name, description, sortOrder } = cmd.payload.changes
      return {
        ...list,
        ...(name !== undefined ? { name: cleanName(name) } : {}),
        ...(description !== undefined ? { description: description?.trim() || null } : {}),
        ...(sortOrder ? { sortOrder } : {}),
        updatedAt: cmd.createdAt,
      }
    }
    case 'DeleteList':
      return undefined
    case 'AddToList': {
      if (!list) return list
      const have = new Set(list.entries.map((e) => e.mediaItemId))
      const added = [...new Set(cmd.payload.mediaItemIds)]
        .filter((m) => !have.has(m))
        .map((mediaItemId) => ({ mediaItemId, addedAt: cmd.createdAt }))
      return { ...list, entries: [...list.entries, ...added], updatedAt: cmd.createdAt }
    }
    case 'RemoveFromList':
      if (!list) return list
      return { ...list, entries: list.entries.filter((e) => e.mediaItemId !== cmd.payload.mediaItemId) }
    case 'ReorderList': {
      if (!list) return list
      const order = reorder(
        list.entries.map((e) => e.mediaItemId),
        cmd.payload.mediaItemIds,
      )
      const byId = new Map(list.entries.map((e) => [e.mediaItemId, e]))
      return { ...list, sortOrder: 'MANUAL', entries: order.map((m) => byId.get(m)!), updatedAt: cmd.createdAt }
    }
    default:
      return list
  }
}

/** The progress of a media item after the command (UC-15). */
export function reduceProgress(p: Progress | undefined, id: string, cmd: AnyCommand): Progress | undefined {
  if (!('id' in cmd.payload) || cmd.payload.id !== id) return p
  const fresh = (): Progress => ({
    id,
    status: 'NOT_STARTED',
    currentPosition: 0,
    round: 1,
    review: null,
    startedOn: null,
    completedOn: null,
    lastSessionOn: null,
    sessions: [],
    createdAt: cmd.createdAt,
    updatedAt: cmd.createdAt,
    version: 0,
  })
  switch (cmd.type) {
    case 'LogSession': {
      const { sessionId, date, amount, sections, durationMinutes, total } = cmd.payload
      const before = p ?? fresh()
      if (before.status === 'COMPLETED' || !total || before.sessions.some((s) => s.id === sessionId)) return p
      const logged = logSession(total, before.currentPosition, amount)
      const session = {
        id: sessionId,
        round: before.round,
        date,
        amount: logged.counted,
        positionAfter: logged.position,
        sections: sections?.trim() || null,
        durationMinutes,
        createdAt: cmd.createdAt,
      }
      return {
        ...before,
        status: logged.status,
        currentPosition: logged.position,
        startedOn: before.startedOn ?? date,
        completedOn: logged.status === 'COMPLETED' ? date : null,
        lastSessionOn: !before.lastSessionOn || date > before.lastSessionOn ? date : before.lastSessionOn,
        sessions: [...before.sessions, session].sort((a, b) =>
          a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date),
        ),
        updatedAt: cmd.createdAt,
      }
    }
    case 'DeleteSession':
      return p && { ...withoutSession(p, cmd.payload.sessionId, cmd.payload.total), updatedAt: cmd.createdAt }
    case 'RestartProgress':
      if (!p || p.status !== 'COMPLETED') return p
      return {
        ...p,
        status: 'IN_PROGRESS',
        currentPosition: 0,
        round: p.round + 1,
        startedOn: cmd.payload.date,
        completedOn: null,
        lastSessionOn: cmd.payload.date,
        updatedAt: cmd.createdAt,
      }
    case 'ReviewItem':
      return { ...(p ?? fresh()), review: cmd.payload.review?.trim() || null, updatedAt: cmd.createdAt }
    default:
      return p
  }
}

/** The policy after the command. */
export function reducePolicy(policy: StoredPolicy | undefined, id: string, cmd: AnyCommand): StoredPolicy | undefined {
  if (cmd.type !== 'UpdatePolicy' || cmd.payload.id !== id || !policy) return policy
  return { ...policy, ...cmd.payload.changes }
}

// ------------------------------------------------------------------ descriptions

/** The title of the item and the name of the patron a command is about (looked up by the engine). */
export interface Names {
  title?: string
  patron?: string
  list?: string
}

/** Short description for the list of refused changes. */
export function describe(cmd: AnyCommand, names: Names): string {
  switch (cmd.type) {
    case 'AddMediaItem':
      return `Add “${cmd.payload.item.title}”`
    case 'UpdateMediaItem':
      return `Change “${names.title ?? 'item'}”`
    case 'AddCopy':
      return `Add a copy of “${names.title ?? 'item'}”`
    case 'UpdateCopy':
      return 'Change a copy'
    case 'RemoveMediaItem':
      return `Remove “${names.title ?? 'item'}”`
    case 'RemoveCopy':
      return 'Remove a copy'
    case 'MarkCopyLost':
      return 'Record a copy as lost'
    case 'MarkCopyFound':
      return 'Record a copy as found'
    case 'AddPatron':
      return `Add patron ${cmd.payload.name}`
    case 'UpdatePatron':
      return `Change patron ${names.patron ?? ''}`.trim()
    case 'DeactivatePatron':
      return `Deactivate ${names.patron ?? 'patron'}`
    case 'ReactivatePatron':
      return `Reactivate ${names.patron ?? 'patron'}`
    case 'ErasePatron':
      return `Delete the personal data of ${names.patron ?? 'a patron'}`
    case 'UpdatePolicy':
      return 'Change the library policy'
    case 'LendCopy':
      return `Lend “${names.title ?? 'item'}” to ${names.patron ?? 'a patron'}`
    case 'ReturnCopy':
      return `${cmd.payload.lost ? 'Record the loss of' : 'Return'} “${names.title ?? 'item'}” (${names.patron ?? 'patron'})`
    case 'RenewLoan':
      return `Renew the loan of “${names.title ?? 'item'}” (${names.patron ?? 'patron'})`
    case 'ReserveMediaItem':
      return `Reserve “${names.title ?? 'item'}” for ${names.patron ?? 'a patron'}`
    case 'CancelReservation':
      return `Cancel the reservation of “${names.title ?? 'item'}” (${names.patron ?? 'patron'})`
    case 'RecordPayment':
      return `Record a payment of ${formatAmount(cmd.payload.amount)} (${names.patron ?? 'patron'})`
    case 'WaiveFine':
      return `Waive a fine of ${names.patron ?? 'a patron'}`
    case 'MarkNotificationsRead':
      return cmd.payload.ids.length === 1
        ? 'Mark a notification as read'
        : `Mark ${cmd.payload.ids.length} notifications as read`
    case 'CreateList':
      return `Create the list “${cleanName(cmd.payload.name)}”`
    case 'UpdateList':
      return `Change the list “${names.list ?? 'list'}”`
    case 'DeleteList':
      return `Delete the list “${names.list ?? 'list'}”`
    case 'AddToList':
      return cmd.payload.mediaItemIds.length === 1
        ? `Add “${names.title ?? 'item'}” to “${names.list ?? 'list'}”`
        : `Add ${cmd.payload.mediaItemIds.length} items to “${names.list ?? 'list'}”`
    case 'RemoveFromList':
      return `Remove “${names.title ?? 'item'}” from “${names.list ?? 'list'}”`
    case 'ReorderList':
      return `Reorder the list “${names.list ?? 'list'}”`
    case 'LogSession':
      return `Log a session of “${names.title ?? 'item'}”`
    case 'DeleteSession':
      return `Delete a session of “${names.title ?? 'item'}”`
    case 'RestartProgress':
      return `Restart “${names.title ?? 'item'}”`
    case 'ReviewItem':
      return `Review “${names.title ?? 'item'}”`
  }
}
