/**
 * UC-4 Retrieve Online Metadata on the device: asking the server (which asks Google Books or OMDb) and the review
 * of the results (FR-21 – FR-25). Nothing is stored until the librarian accepts fields; accepted fields become
 * part of the item and are saved with the normal catalog commands.
 */
import { ApiError, api } from '../lib/http'
import { localToday, normalizeIsbn } from './rules'
import { SOURCE_LABEL, type MediaItemData, type MetadataSource, type OnlineMetadata } from './types'

/** One result of an online service (server: MetadataResult). */
export interface MetadataResult {
  source: MetadataSource
  title: string
  authors: string[]
  publisher: string | null
  pageCount: number | null
  isbn: string | null
  director: string | null
  studio: string | null
  runtimeMinutes: number | null
  year: number | null
  genre: string | null
  language: string | null
  synopsis: string | null
  coverImage: string | null
  averageRating: number | null
  ratingScale: number | null
  ratingCount: number | null
  sourceLink: string | null
}

/** The user waits at most this long (FR-25, NFR-10). Tests make it shorter. */
export const lookupConfig = { timeoutMs: 5000 }

export type LookupQuery =
  | { kind: 'BOOK'; isbn: string }
  /** title, author or both (at least one) */
  | { kind: 'BOOK'; title: string | null; author: string | null }
  | { kind: 'DVD'; title: string; year: number | null }

/**
 * What can be looked up with the entered data: a book by its ISBN if valid, otherwise by title and/or author;
 * a DVD by its title (OMDb cannot search by director). Null if there is nothing to search with.
 */
export function queryFor(d: MediaItemData): LookupQuery | null {
  if (d.kind === 'BOOK') {
    const isbn = normalizeIsbn(d.isbn)
    if (isbn) return { kind: 'BOOK', isbn }
    const title = d.title.trim() || null
    const author = d.authors[0]?.trim() || null
    return title || author ? { kind: 'BOOK', title, author } : null
  }
  const title = d.title.trim()
  return title ? { kind: 'DVD', title, year: d.year } : null
}

export function describeQuery(q: LookupQuery): string {
  if ('isbn' in q) return `ISBN ${q.isbn}`
  if (q.kind === 'BOOK' && !q.title) return `books by “${q.author}”`
  if (q.kind === 'BOOK' && q.author) return `“${q.title}” by “${q.author}”`
  return `“${q.title}”`
}

export function sourceOf(q: LookupQuery): MetadataSource {
  return q.kind === 'BOOK' ? 'GOOGLE_BOOKS' : 'OMDB'
}

export async function lookup(q: LookupQuery): Promise<MetadataResult[]> {
  const params = new URLSearchParams()
  if ('isbn' in q) params.set('isbn', q.isbn)
  else {
    if (q.title) params.set('title', q.title)
    if (q.kind === 'BOOK' && q.author) params.set('author', q.author)
    if (q.kind === 'DVD' && q.year) params.set('year', String(q.year))
  }
  const path = `/api/metadata/${q.kind === 'BOOK' ? 'book' : 'dvd'}?${params}`
  try {
    const answer = await api<{ results: MetadataResult[] }>(path, { timeoutMs: lookupConfig.timeoutMs })
    return answer.results
  } catch (e) {
    throw explain(e, SOURCE_LABEL[sourceOf(q)])
  }
}

const MANUAL = 'You can enter the details yourself and save.'

/** FR-25, NFR-2: what went wrong and what the librarian can do. */
function explain(e: unknown, service: string): unknown {
  if (!(e instanceof ApiError)) return e
  if (e.code === 'TIMEOUT') {
    const seconds = Math.round(lookupConfig.timeoutMs / 1000)
    return new ApiError(
      'TIMEOUT',
      `${service} did not answer within ${seconds} second${seconds === 1 ? '' : 's'}.`,
      `Try again later. ${MANUAL}`,
      0,
    )
  }
  if (e.code === 'NETWORK') {
    return new ApiError(
      'NETWORK',
      navigator.onLine ? 'The server cannot be reached.' : 'This device has no internet connection.',
      `Online details need a connection. ${MANUAL} They can be added later with “Refresh info”.`,
      0,
    )
  }
  return e
}

// ------------------------------------------------------------------ review (FR-23, FR-24)

export type ReviewField =
  | 'title'
  | 'authors'
  | 'publisher'
  | 'year'
  | 'pageCount'
  | 'isbn'
  | 'director'
  | 'studio'
  | 'runtimeMinutes'
  | 'genre'
  | 'language'
  | 'synopsis'
  | 'coverImage'
  | 'rating'

const LABELS: Record<ReviewField, string> = {
  title: 'Title',
  authors: 'Authors',
  publisher: 'Publisher',
  year: 'Year',
  pageCount: 'Page count',
  isbn: 'ISBN',
  director: 'Director',
  studio: 'Studio',
  runtimeMinutes: 'Runtime',
  genre: 'Genre',
  language: 'Language',
  synopsis: 'Synopsis',
  coverImage: 'Cover',
  rating: 'Rating',
}

const BOOK_FIELDS: ReviewField[] = ['title', 'authors', 'publisher', 'year', 'pageCount', 'isbn', 'genre', 'language']
const DVD_FIELDS: ReviewField[] = ['title', 'director', 'studio', 'year', 'runtimeMinutes', 'genre', 'language']
const METADATA_FIELDS: ReviewField[] = ['synopsis', 'coverImage', 'rating']

export interface ReviewRow {
  field: ReviewField
  label: string
  /** the value in the form, as text; null if empty */
  current: string | null
  /** the value of the online service, as text */
  online: string
  /** new: the form is empty; same: nothing to decide; differs: the librarian chooses (FR-24) */
  state: 'new' | 'same' | 'differs'
}

export type Choice = 'online' | 'keep'

export function formatRating(rating: number | null, scale: number | null, count?: number | null): string | null {
  if (rating == null) return null
  const value = `${Number.isInteger(rating) ? rating.toFixed(1) : rating} / ${scale ?? 5}`
  return count ? `${value} (${count.toLocaleString('en-US')} ratings)` : value
}

function display(field: ReviewField, v: unknown): string | null {
  if (v == null) return null
  if (Array.isArray(v)) return v.length ? v.join(', ') : null
  if (field === 'runtimeMinutes') return `${v} min`
  const s = String(v).trim()
  return s ? s : null
}

function currentValue(d: MediaItemData, field: ReviewField): string | null {
  const m = d.onlineMetadata
  if (field === 'synopsis') return m?.synopsis ?? null
  if (field === 'coverImage') return m?.coverImage ?? null
  if (field === 'rating') return m ? formatRating(m.averageRating, m.ratingScale, m.ratingCount) : null
  if (field === 'isbn') return normalizeIsbn(d.isbn) ?? display(field, d.isbn)
  return display(field, d[field])
}

function onlineValue(r: MetadataResult, field: ReviewField): string | null {
  if (field === 'rating') return formatRating(r.averageRating, r.ratingScale, r.ratingCount)
  return display(field, r[field])
}

/** The rows of the review dialog: only fields for which the service has a value. */
export function reviewRows(d: MediaItemData, r: MetadataResult): ReviewRow[] {
  const fields = [...(d.kind === 'BOOK' ? BOOK_FIELDS : DVD_FIELDS), ...METADATA_FIELDS]
  const rows: ReviewRow[] = []
  for (const field of fields) {
    const online = onlineValue(r, field)
    if (online == null) continue
    const current = currentValue(d, field)
    const state = current == null ? 'new' : current === online ? 'same' : 'differs'
    rows.push({ field, label: LABELS[field], current, online, state })
  }
  return rows
}

/** The default choices: take what is missing, keep what the librarian entered (FR-24). */
export function defaultChoices(rows: ReviewRow[]): Partial<Record<ReviewField, Choice>> {
  return Object.fromEntries(rows.map((row) => [row.field, row.state === 'new' ? 'online' : 'keep']))
}

/** The form data with the accepted online values (FR-23). */
export function applyReview(
  d: MediaItemData,
  r: MetadataResult,
  choices: Partial<Record<ReviewField, Choice>>,
  today = localToday(),
): MediaItemData {
  const take = (f: ReviewField) => choices[f] === 'online'
  const next: MediaItemData = { ...d }
  const set = <K extends ReviewField & keyof MediaItemData>(f: K, value: MediaItemData[K]) => {
    if (take(f)) Object.assign(next, { [f]: value })
  }
  set('title', r.title)
  set('year', r.year)
  set('genre', r.genre)
  set('language', r.language)
  if (d.kind === 'BOOK') {
    set('authors', r.authors)
    set('publisher', r.publisher)
    set('pageCount', r.pageCount)
    set('isbn', r.isbn)
  } else {
    set('director', r.director)
    set('studio', r.studio)
    set('runtimeMinutes', r.runtimeMinutes)
  }

  const accepted = METADATA_FIELDS.filter(take)
  if (accepted.length > 0) {
    // fields that were not accepted keep their earlier value from the same service
    const prev = d.onlineMetadata?.source === r.source ? d.onlineMetadata : null
    const meta: OnlineMetadata = {
      source: r.source,
      synopsis: take('synopsis') ? r.synopsis : (prev?.synopsis ?? null),
      coverImage: take('coverImage') ? r.coverImage : (prev?.coverImage ?? null),
      averageRating: take('rating') ? r.averageRating : (prev?.averageRating ?? null),
      ratingScale: take('rating') ? r.ratingScale : (prev?.ratingScale ?? null),
      ratingCount: take('rating') ? r.ratingCount : (prev?.ratingCount ?? null),
      sourceLink: r.sourceLink ?? prev?.sourceLink ?? null,
      retrievedOn: today,
    }
    next.onlineMetadata = meta
  }
  return next
}
