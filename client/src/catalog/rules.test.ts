import { describe, expect, it } from 'vitest'
import { cleanItem, normalizeIsbn, validateCopy, validateItem } from './rules'
import { emptyItemData } from './types'

// The same cases as the server test CatalogRulesTest: device and server must agree.

describe('ISBN', () => {
  it('normalises and checks ISBN-13 and ISBN-10', () => {
    expect(normalizeIsbn('978-0-441-01359-3')).toBe('9780441013593')
    expect(normalizeIsbn('0 441 01359 7')).toBe('0441013597')
    expect(normalizeIsbn('0-8044-2957-x')).toBe('080442957X')
    expect(normalizeIsbn('9780441013594')).toBeNull()
    expect(normalizeIsbn('12345')).toBeNull()
  })
})

describe('media items (FR-10, FR-11)', () => {
  it('a book needs a title and an author', () => {
    const errors = validateItem({ ...emptyItemData('BOOK'), title: ' ' })
    expect(errors.title).toBe('The title is missing.')
    expect(errors.authors).toBe('A book needs at least one author.')
  })

  it('refuses an invalid ISBN and impossible numbers', () => {
    const errors = validateItem({
      ...emptyItemData('BOOK'),
      title: 'Dune',
      authors: ['Frank Herbert'],
      isbn: '978-0441013594',
      year: 99999,
      pageCount: 0,
    })
    expect(errors.isbn).toContain('not a valid ISBN')
    expect(errors.year).toContain('between')
    expect(errors.pageCount).toContain('greater than zero')
  })

  it('a DVD needs only a title; cleaning removes the book fields', () => {
    const dvd = { ...emptyItemData('DVD'), title: ' Interstellar ', isbn: '9780441013593', director: 'Christopher Nolan' }
    expect(validateItem(dvd)).toEqual({})
    const clean = cleanItem(dvd)
    expect(clean.title).toBe('Interstellar')
    expect(clean.isbn).toBeNull()
  })

  it('cleans authors and tags', () => {
    const clean = cleanItem({ ...emptyItemData('BOOK'), title: 'Dune', authors: [' Frank Herbert', 'Frank Herbert', ''], isbn: '978-0441013593' })
    expect(clean.authors).toEqual(['Frank Herbert'])
    expect(clean.isbn).toBe('9780441013593')
  })
})

describe('copies (FR-12)', () => {
  it('needs a condition and no future acquisition date', () => {
    expect(validateCopy({ shelfLocation: null, condition: 'GOOD', acquisitionDate: '2026-11-02' }, '2026-11-01').acquisitionDate).toContain(
      'future',
    )
    expect(validateCopy({ shelfLocation: 'A3', condition: 'GOOD', acquisitionDate: '2026-11-01' }, '2026-11-01')).toEqual({})
  })
})
