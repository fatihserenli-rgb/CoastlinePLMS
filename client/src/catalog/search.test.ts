import { describe, expect, it } from 'vitest'
import { possibleDuplicates, findByIsbn } from './duplicates'
import { fold, genresOf, matchesFilters, matchesText, NO_FILTERS } from './search'
import { emptyItemData, type Copy, type MediaItem } from './types'

const item = (over: Partial<MediaItem>): MediaItem => ({
  ...emptyItemData('BOOK'),
  id: crypto.randomUUID(),
  title: 'x',
  createdAt: '',
  updatedAt: '',
  version: 1,
  ...over,
})

const dune = item({ title: 'Dune', authors: ['Frank Herbert'], isbn: '9780441013593', genre: 'Science fiction', tags: ['classic'] })
const sapiens = item({ title: 'Sapiens', authors: ['Yuval Noah Harari'], genre: 'History' })
const interstellar = item({ kind: 'DVD', title: 'Interstellar', director: 'Christopher Nolan', genre: 'Science fiction' })
const turkish = item({ title: 'İnce Memed', authors: ['Yaşar Kemal'], genre: 'Roman' })

describe('search (FR-18)', () => {
  it('ignores upper and lower case, also for Turkish letters', () => {
    expect(fold('İnce MEMED')).toBe('ince memed')
    expect(matchesText(turkish, 'ince memed')).toBe(true)
    expect(matchesText(turkish, 'YAŞAR')).toBe(true)
    expect(matchesText(turkish, 'yasar')).toBe(true) // also without the Turkish letters
    expect(matchesText(interstellar, 'INTERSTELLAR')).toBe(true)
  })

  it('searches title, creator, ISBN, genre and tags', () => {
    expect(matchesText(dune, 'herbert')).toBe(true)
    expect(matchesText(interstellar, 'nolan')).toBe(true)
    expect(matchesText(dune, '978-0441')).toBe(true) // ISBN with hyphens
    expect(matchesText(dune, 'science')).toBe(true)
    expect(matchesText(dune, 'CLASSIC')).toBe(true)
    expect(matchesText(sapiens, 'herbert')).toBe(false)
  })
})

describe('filters (FR-19)', () => {
  const copy = (condition: Copy['condition']): Copy => ({
    id: 'c',
    mediaItemId: dune.id,
    shelfLocation: null,
    condition,
    acquisitionDate: null,
    status: 'AVAILABLE',
    createdAt: '',
    updatedAt: '',
    version: 1,
  })

  it('keeps only items that satisfy all selected filters', () => {
    const f = { ...NO_FILTERS, kind: 'BOOK' as const, genre: 'science fiction' }
    expect(matchesFilters(dune, f, { total: 1, available: 1, lost: 0 }, [])).toBe(true)
    expect(matchesFilters(interstellar, f, { total: 1, available: 1, lost: 0 }, [])).toBe(false) // DVD
    expect(matchesFilters(sapiens, f, { total: 1, available: 1, lost: 0 }, [])).toBe(false) // genre
  })

  it('filters by availability and condition of the copies', () => {
    expect(matchesFilters(dune, { ...NO_FILTERS, availability: 'available' }, { total: 2, available: 0, lost: 0 }, [])).toBe(false)
    expect(matchesFilters(dune, { ...NO_FILTERS, availability: 'none' }, { total: 2, available: 0, lost: 0 }, [])).toBe(true)
    expect(matchesFilters(dune, { ...NO_FILTERS, condition: 'WORN' }, undefined, [copy('GOOD'), copy('WORN')])).toBe(true)
    expect(matchesFilters(dune, { ...NO_FILTERS, condition: 'DAMAGED' }, undefined, [copy('GOOD')])).toBe(false)
  })

  it('lists each genre once', () => {
    expect(genresOf([dune, interstellar, sapiens])).toEqual(['History', 'Science fiction'])
  })
})

describe('duplicates (FR-13, FR-14)', () => {
  const items = [dune, sapiens, interstellar]

  it('finds an item by its ISBN in any notation', () => {
    expect(findByIsbn(items, '978-0-441-01359-3')).toBe(dune)
    expect(findByIsbn(items, '9780062316097')).toBeUndefined()
  })

  it('warns about the same ISBN or the same title and creator', () => {
    expect(possibleDuplicates(items, { ...emptyItemData('BOOK'), title: 'Other', authors: ['X'], isbn: '978 0441 01359 3' })).toEqual([dune])
    expect(possibleDuplicates(items, { ...emptyItemData('BOOK'), title: ' dune ', authors: ['FRANK HERBERT'] })).toEqual([dune])
    expect(possibleDuplicates(items, { ...emptyItemData('BOOK'), title: 'Dune', authors: ['Brian Herbert'] })).toEqual([])
    // the item being edited is not its own duplicate
    expect(possibleDuplicates(items, { ...dune }, dune.id)).toEqual([])
  })
})
