/**
 * Search and filters of the catalog (FR-18, FR-19). They run on the local copy of the library, so they work
 * offline and answer at once (NFR-8: under 1 second for 10,000 copies).
 */
import type { CopyCounts } from './useCatalog'
import type { ProgressStatus } from '../progress/types'
import { creatorOf, type Condition, type Copy, type MediaItem, type MediaKind } from './types'

/**
 * Text for comparisons without case and accents: "Ayşe" and "AYSE" are the same, as are "İstanbul" and
 * "istanbul" (Turkish dotted/dotless i included).
 */
export function fold(s: string): string {
  return s
    .toLocaleLowerCase('en')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i')
}

/** FR-18: the text is found in the title, creator, ISBN, genre or tags (ignoring upper/lower case). */
export function matchesText(item: MediaItem, query: string): boolean {
  const q = fold(query.trim())
  if (!q) return true
  const digits = query.replace(/[\s-]/g, '')
  if (item.isbn && /^\d{3,}[\dXx]?$/.test(digits) && item.isbn.includes(digits.toUpperCase())) return true
  const fields = [item.title, creatorOf(item), item.genre ?? '', ...item.tags, item.isbn ?? '']
  return fields.some((f) => fold(f).includes(q))
}

/** 'lost': items with a lost copy (the inventory links to it, step 10) */
export type Availability = 'any' | 'available' | 'none' | 'lost'

export interface CatalogFilters {
  kind: MediaKind | 'ALL'
  genre: string | null
  availability: Availability
  condition: Condition | null
  /** FR-19: the items of a custom list (step 11) */
  list?: string | null
  /** FR-61: the reading or viewing progress (step 12; the dashboard links to the items in progress) */
  progress?: ProgressStatus | null
}

export const NO_FILTERS: CatalogFilters = {
  kind: 'ALL',
  genre: null,
  availability: 'any',
  condition: null,
  list: null,
  progress: null,
}

export function hasFilters(f: CatalogFilters) {
  return (
    f.kind !== 'ALL' ||
    f.genre !== null ||
    f.availability !== 'any' ||
    f.condition !== null ||
    !!f.list ||
    !!f.progress
  )
}

/** FR-19: only items that satisfy all selected filters. */
export function matchesFilters(
  item: MediaItem,
  f: CatalogFilters,
  counts: CopyCounts | undefined,
  copies: Copy[] | undefined,
  listItems?: Set<string>,
  progressStatus?: ProgressStatus,
): boolean {
  if (f.list && !listItems?.has(item.id)) return false
  if (f.progress && (progressStatus ?? 'NOT_STARTED') !== f.progress) return false
  if (f.kind !== 'ALL' && item.kind !== f.kind) return false
  if (f.genre && fold(item.genre ?? '') !== fold(f.genre)) return false
  const available = counts?.available ?? 0
  if (f.availability === 'available' && available === 0) return false
  if (f.availability === 'none' && available > 0) return false
  if (f.availability === 'lost' && (counts?.lost ?? 0) === 0) return false
  if (f.condition && !(copies ?? []).some((c) => c.condition === f.condition)) return false
  return true
}

/** The genres used in the catalog, for the genre filter. */
export function genresOf(items: MediaItem[]): string[] {
  const byFold = new Map<string, string>()
  for (const i of items) if (i.genre && !byFold.has(fold(i.genre))) byFold.set(fold(i.genre), i.genre)
  return [...byFold.values()].sort((a, b) => a.localeCompare(b, 'tr'))
}
