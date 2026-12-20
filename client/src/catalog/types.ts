/** Media items and copies as the server sends them (server: CatalogViews). */

export type MediaKind = 'BOOK' | 'DVD'
export type Condition = 'NEW' | 'GOOD' | 'WORN' | 'DAMAGED'
export type CopyStatus = 'AVAILABLE' | 'ON_LOAN' | 'HELD' | 'LOST'

/** The fields of a media item that the librarian enters (FR-10, FR-11). */
export interface MediaItemData {
  kind: MediaKind
  title: string
  genre: string | null
  language: string | null
  year: number | null
  tags: string[]
  notes: string | null
  lowStockThreshold: number
  // Book
  isbn: string | null
  authors: string[]
  publisher: string | null
  pageCount: number | null
  // DVD
  director: string | null
  studio: string | null
  runtimeMinutes: number | null
  discFormat: string | null
  /** accepted online metadata (FR-23), null if none */
  onlineMetadata: OnlineMetadata | null
  /** the librarian's own rating, 1 – 5 stars (FR-58, FR-63; step 11) */
  personalRating: number | null
}

export type MetadataSource = 'GOOGLE_BOOKS' | 'OMDB'
export const SOURCE_LABEL: Record<MetadataSource, string> = { GOOGLE_BOOKS: 'Google Books', OMDB: 'OMDb' }

/** Class OnlineMetadata: what the librarian accepted from Google Books or OMDb (FR-23, FR-26). */
export interface OnlineMetadata {
  source: MetadataSource
  synopsis: string | null
  coverImage: string | null
  averageRating: number | null
  /** 5 for Google Books, 10 for the IMDb rating from OMDb */
  ratingScale: number | null
  ratingCount: number | null
  sourceLink: string | null
  retrievedOn: string | null // YYYY-MM-DD
}

export interface MediaItem extends MediaItemData {
  id: string
  createdAt: string
  updatedAt: string
  version: number
}

export interface CopyData {
  shelfLocation: string | null
  condition: Condition
  acquisitionDate: string | null // YYYY-MM-DD
}

export interface Copy extends CopyData {
  id: string
  mediaItemId: string
  status: CopyStatus
  createdAt: string
  updatedAt: string
  version: number
}

/** One entry of the history of a copy (FR-34, FR-35). */
export interface CopyEvent {
  id: string
  copyId: string
  kind: 'ADDED' | 'CHANGED' | 'LOST' | 'FOUND' | 'REMOVED' | 'LENT' | 'RETURNED' | 'RENEWED' | 'HELD' | 'RELEASED'
  description: string
  occurredAt: string
}

export const KIND_LABEL: Record<MediaKind, string> = { BOOK: 'Book', DVD: 'DVD' }

export const CONDITIONS: { value: Condition; label: string }[] = [
  { value: 'NEW', label: 'New' },
  { value: 'GOOD', label: 'Good' },
  { value: 'WORN', label: 'Worn' },
  { value: 'DAMAGED', label: 'Damaged' },
]
export const CONDITION_LABEL = Object.fromEntries(CONDITIONS.map((c) => [c.value, c.label])) as Record<Condition, string>

export const STATUS_LABEL: Record<CopyStatus, string> = {
  AVAILABLE: 'Available',
  ON_LOAN: 'On loan',
  HELD: 'Held',
  LOST: 'Lost',
}
export const STATUS_COLOR: Record<CopyStatus, string> = {
  AVAILABLE: 'teal',
  ON_LOAN: 'red',
  HELD: 'yellow',
  LOST: 'gray',
}

export const DISC_FORMATS = ['DVD', 'Blu-ray', '4K Blu-ray', 'Other']

/** "Frank Herbert" for a book, the director for a DVD. */
export function creatorOf(item: Pick<MediaItemData, 'kind' | 'authors' | 'director'>): string {
  return item.kind === 'BOOK' ? item.authors.join(', ') : (item.director ?? '')
}

export function emptyItemData(kind: MediaKind): MediaItemData {
  return {
    kind,
    title: '',
    genre: null,
    language: null,
    year: null,
    tags: [],
    notes: null,
    lowStockThreshold: 0,
    isbn: null,
    authors: [],
    publisher: null,
    pageCount: null,
    director: null,
    studio: null,
    runtimeMinutes: null,
    discFormat: null,
    onlineMetadata: null,
    personalRating: null,
  }
}
