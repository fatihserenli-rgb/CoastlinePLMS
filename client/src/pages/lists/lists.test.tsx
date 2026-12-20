import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CustomList } from '../../lists/types'
import { db } from '../../sync/db'
import { copy, item, put, setPolicy } from '../../test/library'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

// UC-14 Manage Custom Lists (FR-55 – FR-58, FR-73) on the device: scenario createSciFiList of the RAD

const sf = (id: string, title: string, over: object) => ({ ...item(id, title), genre: 'Science fiction', ...over })
const dune = sf('dune', 'Dune', { authors: ['Frank Herbert'], tags: ['sci-fi'] })
const neuromancer = sf('neuro', 'Neuromancer', { authors: ['William Gibson'], tags: ['cyberpunk'] })
const blade = sf('blade', 'Blade Runner 2049', { kind: 'DVD', authors: [], director: 'Denis Villeneuve' })
const inter = sf('inter', 'Interstellar', { kind: 'DVD', authors: [], director: 'Christopher Nolan' })
const sapiens = { ...item('sapiens', 'Sapiens'), authors: ['Yuval Noah Harari'], genre: 'History' }

const list = (id: string, name: string, itemIds: string[], over: Partial<CustomList> = {}): CustomList => ({
  id,
  name,
  description: null,
  sortOrder: 'MANUAL',
  createdOn: '2026-11-08',
  entries: itemIds.map((mediaItemId, i) => ({ mediaItemId, addedAt: `2026-11-08T10:0${i}:00Z` })),
  createdAt: '2026-11-08T10:00:00Z',
  updatedAt: '',
  version: 5,
  ...over,
})

async function putLists(lists: CustomList[]) {
  await db.lists.bulkPut(lists)
  await db.serverLists.bulkPut(lists)
}

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  await setPolicy()
  await put({ items: [dune, neuromancer, blade, inter, sapiens], copies: [copy('d1', 'dune', 1)] })
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})

const rowTitles = () => screen.getAllByTestId('list-row').map((r) => within(r).getAllByRole('link')[0].textContent)

describe('scenario createSciFiList (UC-14)', () => {
  it('creates the list, adds four items, sorts by my rating and removes Neuromancer', async () => {
    const { router } = renderApp('/lists')
    expect(await screen.findByTestId('no-lists')).toBeInTheDocument()
    // 1. the custom list "Sci-Fi Weekend"
    await userEvent.click(screen.getByRole('button', { name: 'New list' }))
    const form = await screen.findByRole('dialog', { name: 'New list' })
    await userEvent.type(within(form).getByLabelText('Name'), 'Sci-Fi Weekend')
    await userEvent.click(within(form).getByRole('button', { name: 'Create list' }))
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/lists\/.+/))
    expect(await screen.findByTestId('list-name')).toHaveTextContent('Sci-Fi Weekend')
    expect(screen.getByTestId('empty-list')).toBeInTheDocument()

    // 2. Dune, Neuromancer, Blade Runner 2049 and Interstellar
    await userEvent.click(screen.getByRole('button', { name: 'Add items' }))
    const add = await screen.findByRole('dialog', { name: 'Add items to “Sci-Fi Weekend”' })
    for (const title of ['Dune', 'Neuromancer', 'Blade Runner 2049', 'Interstellar']) {
      await userEvent.click(within(add).getByLabelText(new RegExp(`^${title}`)))
    }
    await userEvent.click(within(add).getByRole('button', { name: 'Add 4 items' }))
    await waitFor(() => expect(screen.getAllByTestId('list-row')).toHaveLength(4))
    expect(rowTitles()).toEqual(['Dune', 'Neuromancer', 'Blade Runner 2049', 'Interstellar'])

    // her ratings (on the pages of the items in real use)
    for (const [id, stars] of [
      ['dune', 5],
      ['inter', 4],
      ['blade', 3],
    ] as const) {
      await db.items.update(id, { personalRating: stars })
    }
    await userEvent.click(screen.getByRole('combobox', { name: 'Sort by' }))
    await userEvent.click(await screen.findByRole('option', { name: 'My rating' }))
    await waitFor(() => expect(rowTitles()).toEqual(['Dune', 'Interstellar', 'Blade Runner 2049', 'Neuromancer']))

    // 3. Neuromancer leaves the list but stays in the catalog
    await userEvent.click(screen.getByRole('button', { name: 'Remove Neuromancer from the list' }))
    await waitFor(() => expect(screen.getAllByTestId('list-row')).toHaveLength(3))
    expect(await db.items.get('neuro')).toBeDefined()
    expect((await db.outbox.toArray()).map((e) => e.type)).toEqual([
      'CreateList',
      'AddToList',
      'UpdateList',
      'RemoveFromList',
    ])
  })

  it('refuses a name that another list uses, while typing (UC-14 1a)', async () => {
    await putLists([list('l1', 'Sci-Fi Weekend', [])])
    renderApp('/lists')
    await userEvent.click(await screen.findByRole('button', { name: 'New list' }))
    const form = await screen.findByRole('dialog', { name: 'New list' })
    await userEvent.type(within(form).getByLabelText('Name'), 'sci-fi weekend')
    expect(await within(form).findByText('A list named “sci-fi weekend” already exists.')).toBeInTheDocument()
    await userEvent.click(within(form).getByRole('button', { name: 'Create list' }))
    expect(await db.outbox.count()).toBe(0)
  })
})

describe('the order, suggestions and deleting (FR-57, FR-58, FR-73)', () => {
  beforeEach(() => putLists([list('l1', 'Sci-Fi Weekend', ['dune', 'neuro', 'blade'])]))

  it('moves an item up in my order', async () => {
    renderApp('/lists/l1')
    await userEvent.click(await screen.findByRole('button', { name: 'Move Blade Runner 2049 up' }))
    await waitFor(() => expect(rowTitles()).toEqual(['Dune', 'Blade Runner 2049', 'Neuromancer']))
    expect((await db.outbox.toArray())[0].payload).toEqual({ id: 'l1', mediaItemIds: ['dune', 'blade', 'neuro'] })
  })

  it('adds only the accepted suggestions (regression: unticking crashed the page)', async () => {
    await putLists([list('l1', 'Sci-Fi Weekend', ['dune'])])
    renderApp('/lists/l1')
    await userEvent.click(await screen.findByRole('button', { name: 'Suggestions' }))
    const dialog = await screen.findByRole('dialog', { name: 'Suggestions for “Sci-Fi Weekend”' })
    const proposed = await within(dialog).findAllByTestId('suggestion')
    expect(proposed).toHaveLength(3) // Neuromancer, Blade Runner 2049, Interstellar
    await userEvent.click(within(proposed[0]).getByRole('checkbox'))
    await userEvent.click(within(proposed[1]).getByRole('checkbox'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1 item' }))
    await waitFor(() => expect(screen.getAllByTestId('list-row')).toHaveLength(2))
    expect((await db.outbox.toArray())[0].payload).toEqual({ id: 'l1', mediaItemIds: ['neuro'] })
  })

  it('suggests items with the same genre, creator or tag and adds the accepted ones', async () => {
    renderApp('/lists/l1')
    await userEvent.click(await screen.findByRole('button', { name: 'Suggestions' }))
    const dialog = await screen.findByRole('dialog', { name: 'Suggestions for “Sci-Fi Weekend”' })
    const proposed = await within(dialog).findAllByTestId('suggestion')
    // Interstellar shares the genre; Sapiens (History) does not
    expect(proposed.map((p) => p.textContent)).toEqual([
      expect.stringMatching(/^Interstellar.*same genre: Science fiction/),
    ])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 1 item' }))
    await waitFor(() => expect(screen.getAllByTestId('list-row')).toHaveLength(4))
  })

  it('deletes the list; its items stay in the catalog', async () => {
    const { router } = renderApp('/lists/l1')
    await userEvent.click(await screen.findByRole('button', { name: 'List actions' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete list' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete list' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/lists'))
    expect(await db.lists.get('l1')).toBeUndefined()
    expect(await db.items.count()).toBe(5)
  })
})

describe('lists on the page of an item and in the catalog (FR-56, FR-19)', () => {
  it('adds the item to a list; shows my rating', async () => {
    await putLists([list('l1', 'Sci-Fi Weekend', []), list('l2', 'To read', ['dune'])])
    renderApp('/catalog/dune')
    const card = await screen.findByTestId('item-lists')
    expect(within(card).getByText('To read')).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Add to list' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sci-Fi Weekend' }))
    await waitFor(async () => expect((await db.lists.get('l1'))!.entries.map((e) => e.mediaItemId)).toEqual(['dune']))
    // an item may be in several lists
    expect(await within(card).findByText('Sci-Fi Weekend')).toBeInTheDocument()

    // my rating (clicking the stars needs a real browser: e2e)
    await db.items.update('dune', { personalRating: 4 })
    await waitFor(() => expect(within(screen.getByTestId('my-rating')).getByRole('radio', { name: '4' })).toBeChecked())
  })

  it('filters the catalog by a list', async () => {
    await putLists([list('l1', 'Sci-Fi Weekend', ['dune', 'inter'])])
    renderApp('/catalog?list=l1')
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(2))
  })

  it('a removed item leaves its lists (FR-16)', async () => {
    await putLists([list('l1', 'Sci-Fi Weekend', ['dune', 'inter'])])
    renderApp('/catalog/sapiens')
    await screen.findByTestId('item-lists')
    await db.lists.update('l1', {
      entries: [...(await db.lists.get('l1'))!.entries, { mediaItemId: 'sapiens', addedAt: '' }],
    })
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(async () =>
      expect((await db.outbox.toArray())[0]?.payload).toMatchObject({ id: 'sapiens', listIds: ['l1'] }),
    )
  })
})
