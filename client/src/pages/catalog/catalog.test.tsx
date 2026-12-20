import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../sync/db'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  // logged in; the server cannot be reached, so every change stays on the device
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})
afterEach(() => vi.unstubAllGlobals())

describe('catalog (UC-3)', () => {
  it('starts with an empty library', async () => {
    renderApp('/catalog')
    expect(await screen.findByTestId('catalog-empty')).toHaveTextContent('Your library is empty')
  })

  it('checks the entries of a book before saving', async () => {
    renderApp('/catalog/new')
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByText('The title is missing.')).toBeInTheDocument()
    expect(screen.getByText('A book needs at least one author.')).toBeInTheDocument()
    expect(await db.outbox.count()).toBe(0)
  })

  it('removes an error as soon as the field is corrected', async () => {
    renderApp('/catalog/new')
    await userEvent.type(await screen.findByLabelText(/^Title/), 'Dune')
    const authors = screen.getAllByLabelText(/^Authors/).find((el) => el.tagName === 'INPUT')!
    await userEvent.type(authors, 'Frank Herbert{enter}')
    const isbn = screen.getByLabelText('ISBN')
    await userEvent.type(isbn, '978-0441013594')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText(/is not a valid ISBN/)).toBeInTheDocument()

    // still wrong while typing, gone when the ISBN is valid
    await userEvent.clear(isbn)
    await userEvent.type(isbn, '978-044101359')
    expect(screen.getByText(/is not a valid ISBN/)).toBeInTheDocument()
    await userEvent.type(isbn, '3')
    expect(screen.queryByText(/is not a valid ISBN/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Some entries are missing/)).not.toBeInTheDocument()
  }, 15_000) // types about 60 characters: slower than 5 s when the whole suite runs in parallel

  it('adds a book with its first copy, also without a connection', async () => {
    const { router } = renderApp('/catalog/new')
    await userEvent.type(await screen.findByLabelText(/^Title/), 'Dune')
    // TagsInput labels both its pill container and its input: type into the input
    const authors = screen.getAllByLabelText(/^Authors/).find((el) => el.tagName === 'INPUT')!
    await userEvent.type(authors, 'Frank Herbert{enter}')
    await userEvent.type(screen.getByLabelText('ISBN'), '978-0441013593')
    await userEvent.type(screen.getByLabelText('Shelf location'), 'A3')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/catalog\/[0-9a-f-]{36}$/))
    expect(await screen.findByRole('heading', { name: 'Dune' })).toBeInTheDocument()
    const copies = await screen.findByTestId('copies-table')
    expect(within(copies).getByText('A3')).toBeInTheDocument()
    expect(within(copies).getByText('Available')).toBeInTheDocument()
    expect(screen.getByTestId('not-synced')).toBeInTheDocument()

    const queued = await db.outbox.toArray()
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({ type: 'AddMediaItem', state: 'pending' })
    expect((queued[0].payload as { item: { isbn: string } }).item.isbn).toBe('9780441013593')
  })
})
