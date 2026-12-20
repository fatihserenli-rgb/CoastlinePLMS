/**
 * Catalog rules on the device – the mirror of the server rules (server: domain/catalog/CatalogRules.java,
 * Isbn.java). They let the librarian work offline (FR-79); the server checks every change again.
 */
import { localToday } from '../lib/clock'
import type { CopyData, MediaItemData } from './types'
import { DISC_FORMATS } from './types'

export const MIN_YEAR = 1000
export const MAX_YEAR = 2100

/** Removes spaces and hyphens and checks length and check digit; null if not a valid ISBN. */
export function normalizeIsbn(raw: string | null | undefined): string | null {
  if (!raw) return null
  const s = raw.replace(/[\s-]/g, '').toUpperCase()
  if (/^\d{13}$/.test(s)) {
    let sum = 0
    for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3)
    return (10 - (sum % 10)) % 10 === Number(s[12]) ? s : null
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    let sum = 0
    for (let i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : Number(s[i])) * (10 - i)
    return sum % 11 === 0 ? s : null
  }
  return null
}

export type FieldErrors = Partial<Record<string, string>>

/** Errors per field (empty object = valid), with the same texts as the server. */
export function validateItem(d: MediaItemData): FieldErrors {
  const e: FieldErrors = {}
  if (!d.title.trim()) e.title = 'The title is missing.'
  if (d.year != null && (d.year < MIN_YEAR || d.year > MAX_YEAR))
    e.year = `The year must be between ${MIN_YEAR} and ${MAX_YEAR}.`
  if (d.lowStockThreshold < 0) e.lowStockThreshold = 'The low-stock threshold cannot be negative.'
  if (d.kind === 'BOOK') {
    if (!d.authors.some((a) => a.trim())) e.authors = 'A book needs at least one author.'
    if (d.isbn && d.isbn.trim() && !normalizeIsbn(d.isbn)) e.isbn = `"${d.isbn.trim()}" is not a valid ISBN.`
    if (d.pageCount != null && d.pageCount <= 0) e.pageCount = 'The page count must be greater than zero.'
  } else {
    if (d.runtimeMinutes != null && d.runtimeMinutes <= 0) e.runtimeMinutes = 'The runtime must be greater than zero.'
    if (d.discFormat && !DISC_FORMATS.includes(d.discFormat))
      e.discFormat = `The disc format must be one of ${DISC_FORMATS.join(', ')}.`
  }
  return e
}

export function validateCopy(d: CopyData, today = localToday()): FieldErrors {
  const e: FieldErrors = {}
  if (!d.condition) e.condition = 'The condition of the copy is missing.'
  if (d.acquisitionDate && d.acquisitionDate > today) e.acquisitionDate = 'The acquisition date cannot be in the future.'
  return e
}

/** Cleans the data like the server does: trimmed texts, normalised ISBN, no fields of the other kind. */
export function cleanItem(d: MediaItemData): MediaItemData {
  const text = (s: string | null) => (s && s.trim() ? s.trim() : null)
  const list = (l: string[]) => [...new Set(l.map((x) => x.trim()).filter(Boolean))]
  const common = {
    kind: d.kind,
    title: d.title.trim(),
    genre: text(d.genre),
    language: text(d.language),
    year: d.year,
    tags: list(d.tags),
    notes: text(d.notes),
    lowStockThreshold: d.lowStockThreshold ?? 0,
    personalRating: d.personalRating ?? null,
    // online metadata of a book comes from Google Books, of a DVD from OMDb (FR-21, FR-22)
    onlineMetadata:
      d.onlineMetadata && d.onlineMetadata.source === (d.kind === 'BOOK' ? 'GOOGLE_BOOKS' : 'OMDB') ? d.onlineMetadata : null,
  }
  return d.kind === 'BOOK'
    ? {
        ...common,
        isbn: normalizeIsbn(d.isbn),
        authors: list(d.authors),
        publisher: text(d.publisher),
        pageCount: d.pageCount,
        director: null,
        studio: null,
        runtimeMinutes: null,
        discFormat: null,
      }
    : {
        ...common,
        isbn: null,
        authors: [],
        publisher: null,
        pageCount: null,
        director: text(d.director),
        studio: text(d.studio),
        runtimeMinutes: d.runtimeMinutes,
        discFormat: text(d.discFormat),
      }
}

/** Today on the device, following the developer clock (see lib/clock.ts). */
export { localToday }
