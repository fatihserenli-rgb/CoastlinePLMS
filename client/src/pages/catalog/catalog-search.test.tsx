import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyItemData, type Copy, type MediaItem } from '../../catalog/types'
import { db } from '../../sync/db'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

const item = (over: Partial<MediaItem>): MediaItem => ({
  ...emptyItemData('BOOK'),
  id: crypto.randomUUID(),
  title: 'x',
  createdAt: '2026-11-01T09:00:00Z',
  updatedAt: '',
  version: 1,
  ...over,
})
const copy = (mediaItemId: string, over: Partial<Copy> = {}): Copy => ({
  id: crypto.randomUUID(),
  mediaItemId,
  shelfLocation: 'A3',
  condition: 'GOOD',
  acquisitionDate: null,
  status: 'AVAILABLE',
  createdAt: '2026-11-01T09:00:00Z',
  updatedAt: '',
  version: 1,
  ...over,
})

const dune = item({ title: 'Dune', authors: ['Frank Herbert'], isbn: '9780441013593', genre: 'Science fiction' })
const sapiens = item({ title: 'Sapiens', authors: ['Yuval Noah Harari'], genre: 'History' })
const interstellar = item({ kind: 'DVD', title: 'Interstellar', director: 'Christopher Nolan', genre: 'Science fiction' })

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  await db.items.bulkPut([dune, sapiens, interstellar])
  await db.copies.bulkPut([copy(dune.id), copy(dune.id, { status: 'ON_LOAN' }), copy(sapiens.id), copy(interstellar.id)])
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})
afterEach(() => vi.unstubAllGlobals())

const titles = () => screen.queryAllByTestId('catalog-item').map((el) => within(el).getAllByText(/./)[0].textContent)

describe('catalog search and filters (UC-6)', () => {
  it('finds items by author and shows how many match', async () => {
    renderApp('/catalog')
    await screen.findAllByTestId('catalog-item')
    await userEvent.type(screen.getByLabelText('Search the catalog'), 'HERBERT')
    await waitFor(() => expect(titles()).toEqual(['Dune']))
    expect(screen.getByTestId('catalog-count')).toHaveTextContent('1 of 3 items')
  })

  it('offers to clear the filters when nothing matches (UC-6, 2a)', async () => {
    const { router } = renderApp('/catalog?q=tolkien')
    expect(await screen.findByTestId('catalog-no-match')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }))
    await waitFor(() => expect(titles()).toHaveLength(3))
    expect(router.state.location.search).toBe('')
  })

  it('combines the type filter with the search (FR-19)', async () => {
    renderApp('/catalog?q=science&kind=DVD')
    await waitFor(() => expect(titles()).toEqual(['Interstellar']))
  })
})

describe('duplicate warning (FR-14)', () => {
  it('warns when the ISBN is already in the catalog and offers a new copy instead', async () => {
    renderApp('/catalog/new?isbn=978-0-441-01359-3')
    const warning = await screen.findByTestId('duplicate-warning')
    await waitFor(() => expect(warning).toHaveTextContent('“Dune” is already in your catalog (2 copies, same ISBN)'))
    expect(within(warning).getByRole('link', { name: 'Add a copy to it instead' })).toHaveAttribute(
      'href',
      `/catalog/${dune.id}?addCopy=1`,
    )
  })

  it('fills the empty fields from the catalog item with the same ISBN', async () => {
    renderApp('/catalog/new')
    await userEvent.type(await screen.findByLabelText(/^ISBN/), '9780441013593')
    expect(await screen.findByTestId('copied-from-catalog')).toHaveTextContent('copied from “Dune”')
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Dune')
    expect(screen.getByText('Frank Herbert')).toBeInTheDocument() // the author as a tag
    expect(screen.getByLabelText(/^Genre/)).toHaveValue('Science fiction')
  })

  it('does not overwrite a title that was typed before the ISBN', async () => {
    renderApp('/catalog/new')
    await userEvent.type(await screen.findByLabelText(/^Title/), 'My own title')
    await userEvent.type(screen.getByLabelText(/^ISBN/), '9780441013593')
    await screen.findByTestId('duplicate-warning')
    expect(screen.getByLabelText(/^Title/)).toHaveValue('My own title')
    expect(screen.queryByTestId('copied-from-catalog')).not.toBeInTheDocument()
  })

  it('keeps working when the title is typed and deleted again', async () => {
    renderApp('/catalog/new')
    const title = await screen.findByLabelText(/^Title/)
    await userEvent.type(title, 'Du')
    await userEvent.clear(title)
    expect(screen.getByLabelText(/^Title/)).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('The title is missing.')).toBeInTheDocument()
  })

  it('asks before saving a duplicate as a new item', async () => {
    renderApp('/catalog/new')
    await userEvent.type(await screen.findByLabelText(/^Title/), 'dune')
    const authors = screen.getAllByLabelText(/^Authors/).find((el) => el.tagName === 'INPUT')!
    await userEvent.type(authors, 'frank herbert{enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('button', { name: 'Save as a new item anyway' })).toBeInTheDocument()
    expect(await db.outbox.count()).toBe(0)
    await userEvent.click(screen.getByRole('button', { name: 'Save as a new item anyway' }))
    await waitFor(async () => expect(await db.outbox.count()).toBe(1))
  })
})

describe('scan page (FR-13)', () => {
  it('looks up a typed ISBN (or one from a USB scanner) in the catalog', async () => {
    renderApp('/scan')
    // jsdom has no camera: the page says so and offers the ISBN field
    expect(await screen.findByTestId('camera-error')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/^ISBN/), '9780441013593{enter}')
    const result = await screen.findByTestId('scan-result')
    expect(result).toHaveTextContent('found in your catalog')
    expect(result).toHaveTextContent('Dune')
    expect(result).toHaveTextContent('you already own 2 copies')
  })

  it('offers to add an unknown ISBN as a new book', async () => {
    renderApp('/scan')
    await userEvent.type(await screen.findByLabelText(/^ISBN/), '978-0-06-231609-7{enter}')
    const result = await screen.findByTestId('scan-result')
    expect(result).toHaveTextContent('Not in your catalog yet')
    expect(within(result).getByRole('link', { name: /Add as new book/ })).toHaveAttribute(
      'href',
      '/catalog/new?isbn=9780062316097',
    )
  })

  it('explains an invalid number', async () => {
    renderApp('/scan')
    await userEvent.type(await screen.findByLabelText(/^ISBN/), '12345{enter}')
    expect(await screen.findByTestId('scan-result')).toHaveTextContent('“12345” is not a valid ISBN.')
  })
})

describe('removal rules (FR-17)', () => {
  it('refuses to remove an item with a copy on loan and explains why', async () => {
    renderApp(`/catalog/${dune.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    const refusal = await screen.findByTestId('refusal')
    expect(refusal).toHaveTextContent('“Dune” has a copy on loan and cannot be removed.')
    expect(refusal).toHaveTextContent('Record the return of the copy first.')
    expect(await db.outbox.count()).toBe(0)
  })

  it('removes an item without loans after confirmation', async () => {
    const { router } = renderApp(`/catalog/${sapiens.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('The item and its 1 copy are removed')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/catalog'))
    expect(await db.items.get(sapiens.id)).toBeUndefined()
    expect(await db.copies.where('mediaItemId').equals(sapiens.id).count()).toBe(0)
  })
})
