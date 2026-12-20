import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { MediaItem } from '../../catalog/types'
import { localToday } from '../../lib/clock'
import type { Progress, ProgressSession } from '../../progress/types'
import { db } from '../../sync/db'
import { item, put, setPolicy } from '../../test/library'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

// UC-15 Track Progress (FR-59 – FR-63, FR-75, FR-76) on the device: scenarios trackReadingProgress and
// logReadingOnTheTrain of the RAD

const wind: MediaItem = { ...item('wind', 'The Name of the Wind'), authors: ['Patrick Rothfuss'], pageCount: 662 }
const interstellar: MediaItem = {
  ...item('inter', 'Interstellar'),
  kind: 'DVD',
  authors: [],
  director: 'Christopher Nolan',
  runtimeMinutes: null,
}
const dune: MediaItem = { ...item('dune', 'Dune'), pageCount: 412 }

const session = (id: string, date: string, amount: number, positionAfter: number, over: Partial<ProgressSession> = {}) => ({
  id,
  round: 1,
  date,
  amount,
  positionAfter,
  sections: null,
  durationMinutes: null,
  createdAt: `${date}T20:00:00Z`,
  ...over,
})

const progress = (id: string, sessions: ProgressSession[], over: Partial<Progress> = {}): Progress => ({
  id,
  status: 'IN_PROGRESS',
  currentPosition: sessions.at(-1)?.positionAfter ?? 0,
  round: 1,
  review: null,
  startedOn: sessions[0]?.date ?? null,
  completedOn: null,
  lastSessionOn: sessions.at(-1)?.date ?? null,
  sessions,
  createdAt: '2026-11-04T20:00:00Z',
  updatedAt: '',
  version: 3,
  ...over,
})

async function putProgress(...rows: Progress[]) {
  await db.progress.bulkPut(rows)
  await db.serverProgress.bulkPut(rows)
}

const outbox = async () => (await db.outbox.toArray()).map((e) => ({ type: e.type, payload: e.payload }))

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  await setPolicy()
  await put({ items: [wind, interstellar, dune] })
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})

async function logSession(values: Record<string, string>) {
  const card = await screen.findByTestId('progress-card')
  await userEvent.click(within(card).getByRole('button', { name: 'Log session' }))
  const dialog = await screen.findByRole('dialog', { name: /^Log session – / })
  for (const [label, value] of Object.entries(values)) {
    await userEvent.type(within(dialog).getByLabelText(label), value)
  }
  return dialog
}

describe('scenario trackReadingProgress (UC-15)', () => {
  it('logs 45 pages: 412 of 662 pages (62 %), 250 pages remaining', async () => {
    await putProgress(progress('wind', [session('s1', '2026-11-04', 367, 367)]))
    renderApp('/catalog/wind')
    const card = await screen.findByTestId('progress-card')
    expect(await within(card).findByTestId('progress-position')).toHaveTextContent('367 of 662 pages')

    const dialog = await logSession({ 'Pages read': '45' })
    expect(within(dialog).getByTestId('session-preview')).toHaveTextContent('Afterwards: 412 of 662 pages (62 %)')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save session' }))

    await waitFor(() => expect(within(card).getByTestId('progress-position')).toHaveTextContent('412 of 662 pages'))
    expect(within(card).getByTestId('progress-percent')).toHaveTextContent('62 %')
    expect(within(card).getByTestId('progress-remaining')).toHaveTextContent('250 pages remaining')
    expect(await outbox()).toEqual([
      {
        type: 'LogSession',
        payload: expect.objectContaining({ id: 'wind', amount: 45, total: 662, date: localToday(), durationMinutes: null }),
      },
    ])
  })

  it('logReadingOnTheTrain: 85 pages in 95 minutes – 75 %, about 3 hours left and a milestone (FR-61, FR-75)', async () => {
    await putProgress(progress('wind', [session('s1', '2026-11-04', 367, 367), session('s2', '2026-11-11', 45, 412)]))
    renderApp('/catalog/wind')
    const card = await screen.findByTestId('progress-card')
    // no session with a duration yet: no estimate
    expect(await within(card).findByText('Enter the duration of a session to see the estimated reading time.')).toBeInTheDocument()

    const dialog = await logSession({ 'Pages read': '85', 'Duration in minutes (optional)': '95' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save session' }))

    expect(await screen.findByText('You passed 75 % of “The Name of the Wind” (497 of 662 pages).')).toBeInTheDocument()
    await waitFor(() => expect(within(card).getByTestId('progress-percent')).toHaveTextContent('75 %'))
    expect(within(card).getByTestId('progress-estimate')).toHaveTextContent('about 3 hours of reading left (54 pages per hour)')
  })

  it('more than is left sets the position to the end (FR-62); completing asks for a rating and review (FR-63)', async () => {
    await putProgress(progress('wind', [session('s1', '2026-11-04', 640, 640)]))
    renderApp('/catalog/wind')
    const dialog = await logSession({ 'Pages read': '45' })
    expect(within(dialog).getByTestId('session-capped')).toHaveTextContent(
      'Only 22 pages are left. The position will be set to the end (662 of 662 pages).',
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save session' }))
    expect(await screen.findByText(/You entered 45 pages, but only 22 were left/)).toBeInTheDocument()
    expect(await screen.findByText('You finished reading “The Name of the Wind”. Rate it on its page.')).toBeInTheDocument()

    const review = await screen.findByRole('dialog', { name: 'You completed “The Name of the Wind”' })
    await userEvent.type(within(review).getByLabelText('Review (optional)'), 'A wonderful book.')
    await userEvent.click(within(review).getByRole('button', { name: 'Save' }))

    const card = screen.getByTestId('progress-card')
    await waitFor(() => expect(within(card).getByTestId('progress-status')).toHaveTextContent('Completed'))
    expect(await within(card).findByTestId('progress-review')).toHaveTextContent('“A wonderful book.”')
    expect((await outbox()).map((c) => c.type)).toEqual(['LogSession', 'ReviewItem'])
    expect((await db.progress.get('wind'))!.sessions.at(-1)).toMatchObject({ amount: 22, positionAfter: 662 })

    // UC-15 4a: she reads it again
    await userEvent.click(within(card).getByRole('button', { name: 'Restart' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restart' }))
    await waitFor(() => expect(within(card).getByTestId('progress-status')).toHaveTextContent('In progress'))
    expect(within(card).getByTestId('progress-position')).toHaveTextContent('0 of 662 pages')
    expect((await outbox()).at(-1)).toEqual({ type: 'RestartProgress', payload: { id: 'wind', date: localToday() } })
  })
})

describe('the first session, the history and mistakes (FR-60, FR-76)', () => {
  it('asks for the runtime of a DVD once and logs the minutes watched', async () => {
    renderApp('/catalog/inter')
    const card = await screen.findByTestId('progress-card')
    expect(within(card).getByTestId('progress-status')).toHaveTextContent('Not started')
    const dialog = await logSession({ 'Minutes watched': '95', 'Scenes (optional)': 'Scenes 1–12' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save session' }))
    expect(await within(dialog).findByText('The DVD has no runtime.')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText('Runtime in minutes'), '169')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save session' }))

    await waitFor(() => expect(within(card).getByTestId('progress-position')).toHaveTextContent('95 of 169 minutes'))
    expect(await outbox()).toEqual([
      { type: 'UpdateMediaItem', payload: { id: 'inter', changes: { runtimeMinutes: 169 }, before: { runtimeMinutes: null } } },
      { type: 'LogSession', payload: expect.objectContaining({ amount: 95, sections: 'Scenes 1–12', total: 169 }) },
    ])
  })

  it('a session in the future is refused (NFR-2: cause and next step)', async () => {
    renderApp('/catalog/wind')
    const dialog = await logSession({ 'Pages read': '10' })
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2099-01-01' } })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save session' }))
    expect(await within(dialog).findByText('The date of a session cannot be in the future.')).toBeInTheDocument()
    expect(await db.outbox.count()).toBe(0)
  })

  it('lists the sessions with date, amount and duration; a mistyped session is deleted', async () => {
    await putProgress(
      progress('wind', [
        session('s1', '2026-11-04', 367, 367, { sections: 'Chapters 1–40' }),
        session('s2', '2026-11-11', 85, 452, { durationMinutes: 95 }),
      ]),
    )
    renderApp('/catalog/wind')
    const card = await screen.findByTestId('progress-card')
    await userEvent.click(await within(card).findByRole('button', { name: 'History (2 sessions)' }))
    const rows = within(card).getAllByTestId('session-row')
    expect(rows.map((r) => r.textContent)).toEqual(['11.11.20268545295 min–', '04.11.2026367367–Chapters 1–40'])

    await userEvent.click(within(rows[0]).getByRole('button', { name: 'Delete the session of 11.11.2026' }))
    const confirm = await screen.findByRole('dialog', { name: 'Delete this session?' })
    expect(confirm).toHaveTextContent('The 85 pages of 11.11.2026 are taken back from the progress.')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(within(card).getByTestId('progress-position')).toHaveTextContent('367 of 662 pages'))
    expect(await outbox()).toEqual([{ type: 'DeleteSession', payload: { id: 'wind', sessionId: 's2', total: 662 } }])
  })
})

describe('progress elsewhere: dashboard, catalog and statistics (FR-61, FR-64)', () => {
  beforeEach(() =>
    putProgress(
      progress('wind', [session('s1', '2026-11-04', 367, 367), session('s2', '2026-11-11', 45, 412, { durationMinutes: 50 })]),
      progress('dune', [session('d1', '2026-10-20', 412, 412, { durationMinutes: 480 })], {
        status: 'COMPLETED',
        completedOn: '2026-10-20',
      }),
    ),
  )

  it('the dashboard shows the items in progress and leads to them in the catalog', async () => {
    const { router } = renderApp('/')
    const rows = await screen.findAllByTestId('current-progress-row')
    expect(rows.map((r) => r.textContent)).toEqual(['The Name of the Wind62 %412 of 662 pages'])
    await userEvent.click(within(screen.getByTestId('current-progress')).getByRole('link', { name: 'All (1)' }))
    expect(router.state.location.search).toBe('?progress=IN_PROGRESS')
    const items = await screen.findAllByTestId('catalog-item')
    expect(items).toHaveLength(1)
    expect(within(items[0]).getByTestId('progress-badge')).toHaveTextContent('62 % read')
  })

  it('the catalog filters by progress and shows it on the cards', async () => {
    renderApp('/catalog?progress=COMPLETED')
    await waitFor(() => expect(screen.getAllByTestId('catalog-item')).toHaveLength(1))
    expect(screen.getByTestId('catalog-item')).toHaveTextContent('Dune')
    expect(screen.getByTestId('progress-badge')).toHaveTextContent('Completed')
  })

  it('the reading statistics count the pages, the finished books and the pace', async () => {
    renderApp('/reports/statistics')
    const report = await screen.findByTestId('report-statistics')
    await userEvent.click(within(report).getByText('All time'))
    expect(await within(report).findByTestId('st-pages')).toHaveTextContent('824Pages read')
    expect(within(report).getByTestId('st-sessions')).toHaveTextContent('3Sessions')
    expect(within(report).getByTestId('st-books')).toHaveTextContent('1Books finished')
    // 457 pages in 530 minutes
    expect(within(report).getByTestId('st-pace')).toHaveTextContent('52Pages per hour')
    expect(within(report).getAllByTestId('report-row').map((r) => r.textContent)).toEqual([
      'The Name of the Wind · Book2412 pages in 50 minIn progress',
      'Dune · Book1412 pages in 8 hCompleted',
    ])
  })
})
