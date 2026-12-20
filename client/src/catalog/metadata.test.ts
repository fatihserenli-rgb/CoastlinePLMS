import { describe, expect, it } from 'vitest'
import { DUNE_ONLINE } from '../test/fixtures'
import { applyReview, defaultChoices, queryFor, reviewRows } from './metadata'
import { emptyItemData, type MediaItemData } from './types'

const book = (over: Partial<MediaItemData> = {}): MediaItemData => ({ ...emptyItemData('BOOK'), ...over })

describe('what is looked up (FR-21, FR-22)', () => {
  it('uses a valid ISBN first, then the title with the first author', () => {
    expect(queryFor(book({ isbn: '978-0-441-01359-3', title: 'Dune' }))).toEqual({ kind: 'BOOK', isbn: '9780441013593' })
    expect(queryFor(book({ isbn: '123', title: ' Dune ', authors: ['Frank Herbert'] }))).toEqual({
      kind: 'BOOK',
      title: 'Dune',
      author: 'Frank Herbert',
    })
    expect(queryFor(book())).toBeNull()
    // only an author: Google Books lists the books of the author
    expect(queryFor(book({ authors: ['Ursula K. Le Guin'] }))).toEqual({
      kind: 'BOOK',
      title: null,
      author: 'Ursula K. Le Guin',
    })
    // OMDb cannot search by director
    expect(queryFor({ ...emptyItemData('DVD'), director: 'Christopher Nolan' })).toBeNull()
    expect(queryFor({ ...emptyItemData('DVD'), title: 'Interstellar', year: 2014 })).toEqual({
      kind: 'DVD',
      title: 'Interstellar',
      year: 2014,
    })
  })
})

describe('review of online metadata (FR-23, FR-24)', () => {
  it('offers empty fields for taking over and marks equal ones', () => {
    const rows = reviewRows(book({ isbn: '9780441013593' }), DUNE_ONLINE)
    const byField = Object.fromEntries(rows.map((r) => [r.field, r]))
    expect(byField.title.state).toBe('new')
    expect(byField.isbn.state).toBe('same')
    expect(byField.rating.online).toBe('4.5 / 5 (1,234 ratings)')
    expect(rows.map((r) => r.field)).not.toContain('director')
    expect(defaultChoices(rows).title).toBe('online')
  })

  it('shows both values where the librarian entered something else and keeps the own value by default', () => {
    const rows = reviewRows(book({ title: 'Dune (1st ed.)', pageCount: 412 }), DUNE_ONLINE)
    const title = rows.find((r) => r.field === 'title')!
    expect(title).toMatchObject({ state: 'differs', current: 'Dune (1st ed.)', online: 'Dune' })
    expect(defaultChoices(rows).title).toBe('keep')
    expect(defaultChoices(rows).pageCount).toBe('keep')
  })

  it('stores only the accepted fields', () => {
    const d = book({ title: 'Dune (1st ed.)' })
    const next = applyReview(
      d,
      DUNE_ONLINE,
      { title: 'keep', authors: 'online', pageCount: 'online', synopsis: 'online', coverImage: 'keep', rating: 'online' },
      '2026-11-10',
    )
    expect(next.title).toBe('Dune (1st ed.)')
    expect(next.authors).toEqual(['Frank Herbert'])
    expect(next.pageCount).toBe(896)
    expect(next.publisher).toBeNull() // not accepted
    expect(next.onlineMetadata).toEqual({
      source: 'GOOGLE_BOOKS',
      synopsis: 'Set on the desert planet Arrakis.',
      coverImage: null,
      averageRating: 4.5,
      ratingScale: 5,
      ratingCount: 1234,
      sourceLink: DUNE_ONLINE.sourceLink,
      retrievedOn: '2026-11-10',
    })
  })

  it('keeps earlier metadata that is not replaced ("Refresh info")', () => {
    const before = applyReview(book(), DUNE_ONLINE, defaultChoices(reviewRows(book(), DUNE_ONLINE)), '2026-11-01')
    const newer = { ...DUNE_ONLINE, synopsis: 'A new synopsis.', coverImage: 'https://books.google.com/new.jpg' }
    const after = applyReview(before, newer, { synopsis: 'online' }, '2026-11-10')
    expect(after.onlineMetadata?.synopsis).toBe('A new synopsis.')
    expect(after.onlineMetadata?.coverImage).toBe(DUNE_ONLINE.coverImage)
    expect(after.onlineMetadata?.retrievedOn).toBe('2026-11-10')
  })

  it('leaves the metadata alone if none of its fields is accepted', () => {
    expect(applyReview(book(), DUNE_ONLINE, { title: 'online' }).onlineMetadata).toBeNull()
  })
})
