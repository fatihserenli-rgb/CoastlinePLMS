/**
 * Custom list rules on the device – the mirror of server/domain/list/ListRules.java (FR-55, FR-58, UC-14 1a), tested
 * with rules/list-rules.json (NFR-12) – and the suggestions of FR-73.
 */
import { creatorOf, type MediaItem } from '../catalog/types'
import { fold } from '../catalog/search'
import type { Refusal } from '../catalog/copyRules'
import type { CustomList, ListEntry, ListSort } from './types'

export const MAX_NAME = 100

export const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ')
/** Names are compared without regard to upper and lower case and extra spaces. */
export const nameKey = (name: string) => cleanName(name).toLowerCase()

/** FR-55, UC-14 1a: null if the name can be used, otherwise the reason. */
export function nameRefusal(name: string, otherNames: string[]): (Refusal & { code: string }) | null {
  const n = cleanName(name)
  if (!n) return { code: 'VALIDATION', message: 'Enter a name for the list.', hint: 'For example “Sci-Fi Weekend”.' }
  if (n.length > MAX_NAME)
    return {
      code: 'VALIDATION',
      message: `The name of a list can have at most ${MAX_NAME} characters.`,
      hint: 'Choose a shorter name.',
    }
  if (otherNames.some((o) => nameKey(o) === nameKey(n)))
    return { code: 'VALIDATION', message: `A list named “${n}” already exists.`, hint: 'Choose another name.' }
  return null
}

/** FR-58: the wanted items first, the others after them in their order; unknown ids are left out. */
export function reorder(current: string[], wanted: string[]): string[] {
  const result = new Set(wanted.filter((id) => current.includes(id)))
  current.forEach((id) => result.add(id))
  return [...result]
}

/** An entry with its item, as a list shows it. */
export interface ListRow {
  entry: ListEntry
  item: MediaItem
}

/**
 * FR-58: the items in the order of the list – the manual order, or sorted by title, creator, date added (newest
 * first) or personal rating (best first; unrated last).
 */
export function sortRows(rows: ListRow[], sort: ListSort): ListRow[] {
  const byTitle = (a: ListRow, b: ListRow) => a.item.title.localeCompare(b.item.title, 'tr')
  const sorted = [...rows]
  switch (sort) {
    case 'MANUAL':
      return sorted
    case 'TITLE':
      return sorted.sort(byTitle)
    case 'CREATOR':
      return sorted.sort((a, b) => creatorOf(a.item).localeCompare(creatorOf(b.item), 'tr') || byTitle(a, b))
    case 'DATE_ADDED':
      return sorted.sort((a, b) => b.entry.addedAt.localeCompare(a.entry.addedAt) || byTitle(a, b))
    case 'RATING':
      return sorted.sort((a, b) => (b.item.personalRating ?? 0) - (a.item.personalRating ?? 0) || byTitle(a, b))
  }
}

/** A suggested item and why (FR-73). */
export interface Suggestion {
  item: MediaItem
  reasons: string[]
}

const creatorsOf = (i: MediaItem) => (i.kind === 'BOOK' ? i.authors : i.director ? [i.director] : [])

/**
 * FR-73, UC-14 2a: up to {@code limit} items of the catalog that are not in the list and share a genre, a creator or a
 * tag with its items – those sharing the most first, then by title.
 */
export function suggestions(list: Pick<CustomList, 'entries'>, catalog: MediaItem[], limit = 10): Suggestion[] {
  const inList = new Set(list.entries.map((e) => e.mediaItemId))
  const members = catalog.filter((i) => inList.has(i.id))
  const genres = new Map<string, string>()
  const creators = new Map<string, string>()
  const tags = new Map<string, string>()
  for (const m of members) {
    if (m.genre) genres.set(fold(m.genre), m.genre)
    creatorsOf(m).forEach((c) => creators.set(fold(c), c))
    m.tags.forEach((t) => tags.set(fold(t), t))
  }
  const result: Suggestion[] = []
  for (const item of catalog) {
    if (inList.has(item.id)) continue
    const reasons: string[] = []
    creatorsOf(item).forEach((c) => creators.has(fold(c)) && reasons.push(`same creator: ${creators.get(fold(c))}`))
    if (item.genre && genres.has(fold(item.genre))) reasons.push(`same genre: ${genres.get(fold(item.genre))}`)
    item.tags.forEach((t) => tags.has(fold(t)) && reasons.push(`tag: ${tags.get(fold(t))}`))
    if (reasons.length) result.push({ item, reasons })
  }
  return result
    .sort((a, b) => b.reasons.length - a.reasons.length || a.item.title.localeCompare(b.item.title, 'tr'))
    .slice(0, limit)
}
