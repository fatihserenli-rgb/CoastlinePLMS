/**
 * FR-13, FR-14: finding a media item that is already in the catalog – by ISBN, or by the same title and creator.
 */
import { normalizeIsbn } from './rules'
import { fold } from './search'
import { creatorOf, type MediaItem, type MediaItemData } from './types'

export function findByIsbn(items: MediaItem[], raw: string): MediaItem | undefined {
  const isbn = normalizeIsbn(raw)
  return isbn ? items.find((i) => i.isbn === isbn) : undefined
}

/** Items that may be the same as the entered data (FR-14). The item being edited is not counted. */
export function possibleDuplicates(items: MediaItem[], data: MediaItemData, ownId?: string): MediaItem[] {
  const isbn = data.kind === 'BOOK' ? normalizeIsbn(data.isbn) : null
  const title = fold(data.title.trim())
  const creator = fold(creatorOf({ ...data, authors: data.authors.map((a) => a.trim()) }).trim())
  return items.filter((i) => {
    if (i.id === ownId) return false
    if (isbn && i.isbn === isbn) return true
    return !!title && !!creator && i.kind === data.kind && fold(i.title) === title && fold(creatorOf(i)) === creator
  })
}
