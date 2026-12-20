import { expect, test, type APIRequestContext } from '@playwright/test'
import { createLoggedInAccount } from './helpers'

// Step 11: UC-14 Manage Custom Lists (FR-55 – FR-58, FR-73), scenario createSciFiList of the RAD.

const headers = { 'X-PLMS-Client': 'e2e' }

async function push(request: APIRequestContext, commands: { type: string; payload: object }[]) {
  const res = await request.post('/api/sync/push', {
    headers,
    data: { commands: commands.map((c) => ({ id: crypto.randomUUID(), ...c })) },
  })
  const { results } = (await res.json()) as { results: { status: string; message?: string }[] }
  expect(results.filter((r) => r.status !== 'APPLIED')).toEqual([])
}

const book = (id: string, title: string, author: string, genre: string, tags: string[] = []) => ({
  type: 'AddMediaItem',
  payload: { id, item: { kind: 'BOOK', title, authors: [author], genre, tags } },
})
const dvd = (id: string, title: string, director: string, genre: string) => ({
  type: 'AddMediaItem',
  payload: { id, item: { kind: 'DVD', title, director, genre, tags: [], authors: [] } },
})

async function catalog(request: APIRequestContext) {
  const ids = {
    dune: crypto.randomUUID(),
    neuromancer: crypto.randomUUID(),
    blade: crypto.randomUUID(),
    interstellar: crypto.randomUUID(),
    messiah: crypto.randomUUID(),
    sapiens: crypto.randomUUID(),
  }
  await push(request, [
    book(ids.dune, 'Dune', 'Frank Herbert', 'Science fiction', ['sci-fi']),
    book(ids.neuromancer, 'Neuromancer', 'William Gibson', 'Science fiction', ['cyberpunk']),
    dvd(ids.blade, 'Blade Runner 2049', 'Denis Villeneuve', 'Science fiction'),
    dvd(ids.interstellar, 'Interstellar', 'Christopher Nolan', 'Science fiction'),
    book(ids.messiah, 'Dune Messiah', 'Frank Herbert', 'Science fiction', ['sci-fi']),
    book(ids.sapiens, 'Sapiens', 'Yuval Noah Harari', 'History'),
  ])
  return ids
}

test('scenario createSciFiList: create, add, rate, sort by my rating, remove (UC-14)', async ({ page, context }) => {
  test.setTimeout(60_000)
  await createLoggedInAccount(context)
  const ids = await catalog(context.request)

  // 1. Ayşe creates the custom list "Sci-Fi Weekend"
  await page.goto('/lists')
  await expect(page.getByTestId('no-lists')).toBeVisible()
  await page.getByRole('button', { name: 'New list' }).click()
  const form = page.getByRole('dialog', { name: 'New list' })
  await form.getByLabel('Name').fill('Sci-Fi Weekend')
  await form.getByRole('button', { name: 'Create list' }).click()
  await expect(page.getByTestId('list-name')).toHaveText('Sci-Fi Weekend')

  // 2. she adds Dune and Neuromancer and the DVDs Blade Runner 2049 and Interstellar …
  await page.getByRole('button', { name: 'Add items' }).click()
  const add = page.getByRole('dialog', { name: 'Add items to “Sci-Fi Weekend”' })
  for (const title of ['Dune ·', 'Neuromancer', 'Blade Runner 2049', 'Interstellar']) {
    await add.getByText(title, { exact: false }).first().click()
  }
  await add.getByRole('button', { name: 'Add 4 items' }).click()
  await expect(page.getByTestId('list-row')).toHaveCount(4)

  // … rates them on their pages (the stars) …
  for (const [id, stars] of [
    [ids.dune, 5],
    [ids.interstellar, 4],
    [ids.blade, 3],
  ] as const) {
    await page.goto(`/catalog/${id}`)
    const star = page.getByTestId('my-rating').getByRole('radio', { name: String(stars) })
    await page.getByTestId('my-rating').locator(`label[for="${await star.getAttribute('id')}"]`).click()
    await expect(star).toBeChecked()
  }
  // … and sorts the list by her personal rating
  await page.goto('/lists')
  await page.getByTestId('list-card').filter({ hasText: 'Sci-Fi Weekend' }).click()
  await page.getByRole('combobox', { name: 'Sort by' }).click()
  await page.getByRole('option', { name: 'My rating' }).click()
  const rows = page.getByTestId('list-row')
  await expect(rows.nth(0)).toContainText('Dune')
  await expect(rows.nth(1)).toContainText('Interstellar')
  await expect(rows.nth(2)).toContainText('Blade Runner 2049')
  await expect(rows.nth(3)).toContainText('Neuromancer')
  await page.screenshot({ path: `e2e/.results/step11-list-${test.info().project.name}.png`, fullPage: true })

  // 3. she removes Neuromancer; the book stays in the catalog
  await page.getByRole('button', { name: 'Remove Neuromancer from the list' }).click()
  await expect(rows).toHaveCount(3)
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item').filter({ hasText: 'Neuromancer' })).toHaveCount(1)

  // the server has the list in this state (FR-58: sorted by rating)
  await expect(async () => {
    const pull = await (await context.request.get('/api/sync/pull?since=0&limit=1000')).json()
    const lists = (pull.changes as { type: string; data: { name: string; sortOrder: string; entries: unknown[] } }[])
      .filter((c) => c.type === 'customList')
      .map((c) => c.data)
    expect(lists.at(-1)).toMatchObject({ name: 'Sci-Fi Weekend', sortOrder: 'RATING' })
    expect(lists.at(-1)!.entries).toHaveLength(3)
  }).toPass()
})

test('suggestions, lists on the item page, the catalog filter and deleting (FR-56, FR-57, FR-73, FR-19)', async ({ page, context }) => {
  await createLoggedInAccount(context)
  const ids = await catalog(context.request)
  const list = crypto.randomUUID()
  await push(context.request, [
    { type: 'CreateList', payload: { id: list, name: 'Sci-Fi Weekend' } },
    { type: 'AddToList', payload: { id: list, mediaItemIds: [ids.dune] } },
  ])

  // FR-73: Dune Messiah shares the author, the genre and the tag; Sapiens nothing
  await page.goto(`/lists/${list}`)
  await page.getByRole('button', { name: 'Suggestions' }).click()
  const dialog = page.getByRole('dialog', { name: 'Suggestions for “Sci-Fi Weekend”' })
  const suggestions = dialog.getByTestId('suggestion')
  await expect(suggestions.first()).toContainText('Dune Messiah')
  await expect(suggestions.first()).toContainText('same creator: Frank Herbert')
  await expect(dialog.getByText('Sapiens')).toHaveCount(0)
  await page.screenshot({ path: `e2e/.results/step11-suggestions-${test.info().project.name}.png`, fullPage: true })
  // she keeps only Dune Messiah
  const count = await suggestions.count()
  for (let i = 1; i < count; i++) await suggestions.nth(i).getByRole('checkbox').uncheck()
  await expect(dialog.getByRole('button', { name: 'Add 1 item' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Add 1 item' }).click()
  await expect(page.getByTestId('list-row')).toHaveCount(2)

  // FR-56: an item in several lists, from its page
  await page.goto(`/catalog/${ids.sapiens}`)
  const lists = page.getByTestId('item-lists')
  await lists.getByRole('button', { name: 'Add to list' }).click()
  await page.getByRole('menuitem', { name: 'New list…' }).click()
  await page.getByRole('dialog', { name: 'New list' }).getByLabel('Name').fill('To read')
  await page.getByRole('dialog', { name: 'New list' }).getByRole('button', { name: 'Create list' }).click()
  await expect(lists.getByText('To read')).toBeVisible()

  // FR-19: the catalog filtered by a list
  await page.goto(`/catalog?list=${list}`)
  await expect(page.getByTestId('catalog-item')).toHaveCount(2)

  // FR-57: deleting the list keeps its items
  await page.goto(`/lists/${list}`)
  await page.getByRole('button', { name: 'List actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete list' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete list' }).click()
  await expect(page).toHaveURL(/\/lists$/)
  await expect(page.getByTestId('list-card')).toHaveCount(1) // To read
  await page.goto('/catalog')
  await expect(page.getByTestId('catalog-item')).toHaveCount(6)
})
