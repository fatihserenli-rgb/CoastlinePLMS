import { describe, expect, it } from 'vitest'
import shared from '../../../rules/list-rules.json'
import { item } from '../test/library'
import { cleanName, nameRefusal, reorder, sortRows, suggestions, type ListRow } from './listRules'

// the vectors shared with the server (server: ListRulesTest)
const vectors = shared as unknown as {
  name: { name: string; input: string; existing: string[]; result?: string; refusal?: { code: string; message: string; hint: string } }[]
  reorder: { name: string; current: string[]; wanted: string[]; result: string[] }[]
}

describe('list names (FR-55, UC-14 1a) – shared vectors', () => {
  for (const c of vectors.name) {
    it(c.name, () => {
      const refusal = nameRefusal(c.input, c.existing)
      if (c.refusal) expect(refusal).toEqual(c.refusal)
      else {
        expect(refusal).toBeNull()
        expect(cleanName(c.input)).toBe(c.result)
      }
    })
  }
})

describe('manual order (FR-58) – shared vectors', () => {
  for (const c of vectors.reorder) {
    it(c.name, () => expect(reorder(c.current, c.wanted)).toEqual(c.result))
  }
})

// scenario createSciFiList: Dune, Neuromancer, Blade Runner 2049, Interstellar
const book = (id: string, title: string, author: string, extra: object = {}) => ({
  ...item(id, title),
  authors: [author],
  genre: 'Science fiction',
  ...extra,
})
const dvd = (id: string, title: string, director: string, extra: object = {}) => ({
  ...item(id, title),
  kind: 'DVD' as const,
  authors: [],
  director,
  genre: 'Science fiction',
  ...extra,
})
const dune = book('dune', 'Dune', 'Frank Herbert', { personalRating: 5, tags: ['sci-fi', 'classic'] })
const neuromancer = book('neuromancer', 'Neuromancer', 'William Gibson', { personalRating: null, tags: ['cyberpunk'] })
const bladeRunner = dvd('blade', 'Blade Runner 2049', 'Denis Villeneuve', { personalRating: 3 })
const interstellar = dvd('inter', 'Interstellar', 'Christopher Nolan', { personalRating: 4 })
const row = (i: typeof dune, addedAt: string): ListRow => ({ item: i, entry: { mediaItemId: i.id, addedAt } })
const rows = [
  row(dune, '2026-11-01T10:00:00Z'),
  row(neuromancer, '2026-11-01T10:01:00Z'),
  row(bladeRunner, '2026-11-02T10:00:00Z'),
  row(interstellar, '2026-11-03T10:00:00Z'),
]
const titles = (r: ListRow[]) => r.map((x) => x.item.title)

describe('sorting a list (FR-58)', () => {
  it('in my order, by title, creator, date added (newest first) and my rating (best first, unrated last)', () => {
    expect(titles(sortRows(rows, 'MANUAL'))).toEqual(['Dune', 'Neuromancer', 'Blade Runner 2049', 'Interstellar'])
    expect(titles(sortRows(rows, 'TITLE'))).toEqual(['Blade Runner 2049', 'Dune', 'Interstellar', 'Neuromancer'])
    // Christopher Nolan, Denis Villeneuve, Frank Herbert, William Gibson
    expect(titles(sortRows(rows, 'CREATOR'))).toEqual(['Interstellar', 'Blade Runner 2049', 'Dune', 'Neuromancer'])
    expect(titles(sortRows(rows, 'DATE_ADDED'))).toEqual(['Interstellar', 'Blade Runner 2049', 'Neuromancer', 'Dune'])
    expect(titles(sortRows(rows, 'RATING'))).toEqual(['Dune', 'Interstellar', 'Blade Runner 2049', 'Neuromancer'])
  })
})

describe('suggestions (FR-73, UC-14 2a)', () => {
  const herbert2 = book('messiah', 'Dune Messiah', 'Frank Herbert', { tags: ['sci-fi'] })
  const hobbit = { ...item('hobbit', 'The Hobbit'), authors: ['J. R. R. Tolkien'], genre: 'Fantasy', tags: ['classic'] }
  const sapiens = { ...item('sapiens', 'Sapiens'), authors: ['Yuval Noah Harari'], genre: 'History', tags: [] }
  const catalog = [dune, neuromancer, bladeRunner, interstellar, herbert2, hobbit, sapiens]

  it('proposes items that share a creator, a genre or a tag – those sharing the most first', () => {
    const list = { entries: [{ mediaItemId: 'dune', addedAt: '' }] }
    const s = suggestions(list, catalog)
    expect(s.map((x) => x.item.title)).toEqual([
      'Dune Messiah', // creator, genre and tag
      'Blade Runner 2049', // genre
      'Interstellar',
      'Neuromancer',
      'The Hobbit', // tag "classic"
    ])
    expect(s[0].reasons).toEqual(['same creator: Frank Herbert', 'same genre: Science fiction', 'tag: sci-fi'])
    expect(s.map((x) => x.item.id)).not.toContain('sapiens')
  })

  it('leaves out the items of the list and proposes at most 10', () => {
    const many = Array.from({ length: 15 }, (_, i) => book(`b${i}`, `Book ${String(i).padStart(2, '0')}`, `Author ${i}`))
    const list = { entries: [{ mediaItemId: 'dune', addedAt: '' }, { mediaItemId: 'b0', addedAt: '' }] }
    const s = suggestions(list, [dune, ...many])
    expect(s).toHaveLength(10)
    expect(s.map((x) => x.item.id)).not.toContain('b0')
  })

  it('has nothing to propose for an empty list', () => {
    expect(suggestions({ entries: [] }, catalog)).toEqual([])
  })
})
