import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DUNE_ONLINE } from '../../test/fixtures'
import { lookupConfig } from '../../catalog/metadata'
import { emptyItemData, type MediaItem } from '../../catalog/types'
import { db } from '../../sync/db'
import { AYSE, apiError, mockApi, renderApp, setScreen } from '../../test/render'

const me = { 'GET /api/auth/me': { status: 200, body: AYSE } }

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
})

afterEach(() => {
  lookupConfig.timeoutMs = 5000
})

describe('UC-4: online details for a new book', () => {
  it('looks up a scanned ISBN at once and takes over the accepted fields (scenario addDuneWithOnlineMetadata)', async () => {
    const api = mockApi({ ...me, 'GET /api/metadata/book': { status: 200, body: { results: [DUNE_ONLINE] } } })
    renderApp('/catalog/new?isbn=9780441013593')

    const dialog = await screen.findByTestId('review-dialog')
    expect(within(dialog).getByTestId('review-isbn')).toHaveTextContent('Same as yours')
    expect(within(dialog).getByTestId('review-synopsis')).toHaveTextContent('Set on the desert planet Arrakis.')
    await userEvent.click(within(dialog).getByRole('button', { name: /^Use \d+ fields$/ }))

    expect(screen.getByLabelText(/^Title/)).toHaveValue('Dune')
    expect(screen.getByLabelText(/^Page count/)).toHaveValue('896')
    expect(screen.getByTestId('accepted-online-details')).toHaveTextContent('Source: Google Books')
    expect(api.calls.some((c) => c.key === 'GET /api/metadata/book')).toBe(true)

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect(await db.outbox.count()).toBe(1))
    const [cmd] = await db.outbox.toArray()
    const payload = cmd.payload as { item: { title: string; onlineMetadata: { averageRating: number; source: string } } }
    expect(payload.item.title).toBe('Dune')
    expect(payload.item.onlineMetadata).toMatchObject({ source: 'GOOGLE_BOOKS', averageRating: 4.5 })
  })

  it('stores nothing that was not accepted (FR-23)', async () => {
    mockApi({ ...me, 'GET /api/metadata/book': { status: 200, body: { results: [DUNE_ONLINE] } } })
    renderApp('/catalog/new?isbn=9780441013593')
    const dialog = await screen.findByTestId('review-dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText(/^Title/)).toHaveValue('')
    expect(screen.queryByTestId('accepted-online-details')).not.toBeInTheDocument()
  })

  it('lets the librarian choose among several results found by title', async () => {
    const messiah = { ...DUNE_ONLINE, title: 'Dune Messiah', isbn: null, synopsis: null, coverImage: null }
    mockApi({ ...me, 'GET /api/metadata/book': { status: 200, body: { results: [DUNE_ONLINE, messiah] } } })
    renderApp('/catalog/new')
    await userEvent.type(await screen.findByLabelText(/^Title/), 'dune')
    await userEvent.click(screen.getByRole('button', { name: 'Find online details' }))
    const results = await screen.findByTestId('lookup-results')
    await userEvent.click(within(results).getByText('Dune Messiah'))
    const dialog = await screen.findByTestId('review-dialog')
    // the librarian typed "dune": both values are shown, the own one is kept unless chosen otherwise (FR-24)
    const title = within(dialog).getByTestId('review-title')
    expect(title).toHaveTextContent('Yours: dune')
    await userEvent.click(within(title).getByText('Use online'))
    await userEvent.click(within(dialog).getByRole('button', { name: /^Use \d+ fields?$/ }))
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Dune Messiah')
  })

  it('finds books by their author alone', async () => {
    const messiah = { ...DUNE_ONLINE, title: 'Dune Messiah', isbn: null }
    const api = mockApi({ ...me, 'GET /api/metadata/book': { status: 200, body: { results: [DUNE_ONLINE, messiah] } } })
    renderApp('/catalog/new')
    const authors = (await screen.findAllByLabelText(/^Authors/)).find((el) => el.tagName === 'INPUT')!
    await userEvent.type(authors, 'Frank Herbert{enter}')
    expect(screen.getByTestId('online-lookup')).toHaveTextContent('Searches Google Books for books by “Frank Herbert”.')
    await userEvent.click(screen.getByRole('button', { name: 'Find online details' }))
    expect(await screen.findByTestId('lookup-results')).toHaveTextContent('Dune Messiah')
    expect(api.calls.find((c) => c.key === 'GET /api/metadata/book')).toBeDefined()
  })

  it('gives up after the time limit and allows manual entry (FR-25, NFR-10)', async () => {
    lookupConfig.timeoutMs = 1000
    mockApi({ ...me, 'GET /api/metadata/book': { status: 200, body: { results: [] }, delayMs: 3000 } })
    renderApp('/catalog/new?isbn=9780441013593')
    expect(await screen.findByTestId('lookup-waiting')).toHaveTextContent('Asking Google Books for ISBN 9780441013593')
    // the form can be used while waiting
    await userEvent.type(screen.getByLabelText(/^Title/), 'Dune')
    const error = await screen.findByTestId('lookup-error', {}, { timeout: 2500 })
    expect(error).toHaveTextContent('Google Books did not answer within 1 second.')
    expect(error).toHaveTextContent('You can enter the details yourself and save.')
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Dune')
  })

  it('says when nothing was found', async () => {
    mockApi({ ...me, 'GET /api/metadata/book': { status: 200, body: { results: [] } } })
    renderApp('/catalog/new?isbn=9780140449136')
    expect(await screen.findByTestId('lookup-none')).toHaveTextContent('Google Books has nothing for ISBN 9780140449136')
  })

  it('leads to the settings when OMDb has no key (NFR-20)', async () => {
    mockApi({
      ...me,
      'GET /api/metadata/dvd': apiError(
        409,
        'METADATA_KEY_MISSING',
        'Online details for DVDs come from OMDb, which needs an API key.',
        'Enter your free OMDb API key in Settings → Online details, or enter the details yourself.',
      ),
    })
    renderApp('/catalog/new')
    await userEvent.click(await screen.findByRole('radio', { name: 'DVD' }))
    await userEvent.type(screen.getByLabelText(/^Title/), 'Interstellar')
    await userEvent.click(screen.getByRole('button', { name: 'Find online details' }))
    const error = await screen.findByTestId('lookup-error')
    expect(error).toHaveTextContent('needs an API key')
    expect(within(error).getByRole('link', { name: 'Open settings' })).toHaveAttribute('href', '/settings#online-details')
  })

  it('does not search a book that is already in the catalog when its ISBN is scanned', async () => {
    const dune: MediaItem = {
      ...emptyItemData('BOOK'),
      id: crypto.randomUUID(),
      title: 'Dune',
      authors: ['Frank Herbert'],
      isbn: '9780441013593',
      createdAt: '2026-11-01T09:00:00Z',
      updatedAt: '',
      version: 1,
    }
    await db.items.put(dune)
    const api = mockApi({ ...me, 'GET /api/metadata/book': { status: 200, body: { results: [DUNE_ONLINE] } } })
    renderApp('/catalog/new?isbn=9780441013593')
    await screen.findByTestId('duplicate-warning')
    expect(api.calls.some((c) => c.key === 'GET /api/metadata/book')).toBe(false)
  })
})

describe('FR-26: the item page shows the online details', () => {
  it('shows synopsis, rating and a link to the source', async () => {
    const id = crypto.randomUUID()
    await db.items.put({
      ...emptyItemData('BOOK'),
      id,
      title: 'Dune',
      authors: ['Frank Herbert'],
      onlineMetadata: {
        source: 'GOOGLE_BOOKS',
        synopsis: DUNE_ONLINE.synopsis,
        coverImage: null,
        averageRating: 4.5,
        ratingScale: 5,
        ratingCount: 1234,
        sourceLink: DUNE_ONLINE.sourceLink,
        retrievedOn: '2026-11-10',
      },
      createdAt: '2026-11-01T09:00:00Z',
      updatedAt: '',
      version: 1,
    })
    mockApi(me)
    renderApp(`/catalog/${id}`)
    const details = await screen.findByTestId('online-details')
    expect(details).toHaveTextContent('Set on the desert planet Arrakis.')
    expect(details).toHaveTextContent('4.5 / 5 (1,234 ratings)')
    expect(details).toHaveTextContent('Source: Google Books, retrieved on 10.11.2026')
    expect(within(details).getByRole('link', { name: /View on Google Books/ })).toHaveAttribute('href', DUNE_ONLINE.sourceLink)
    expect(screen.getByRole('link', { name: 'Refresh info' })).toHaveAttribute('href', `/catalog/${id}/edit?lookup=1`)
  })
})
