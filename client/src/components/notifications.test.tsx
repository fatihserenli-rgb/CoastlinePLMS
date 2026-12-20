import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AppNotification } from '../notifications/types'
import { emailNote } from '../notifications/useNotifications'
import { db } from '../sync/db'
import { goTo, setPolicy } from '../test/library'
import { AYSE, mockApi, renderApp, setScreen } from '../test/render'

// FR-53: the notifications inside the application, FR-54: the note about the reminder e-mail

const note = (id: string, over: Partial<AppNotification> = {}): AppNotification => ({
  id,
  type: 'DUE_SOON',
  message: 'Dune (copy 1) lent to Mehmet Kaya is due in 2 days (15.11.2026).',
  createdOn: '2026-11-13T09:00:00Z',
  read: false,
  link: '/patrons/mehmet',
  loanId: 'l1',
  reservationId: null,
  mediaItemId: 'dune',
  patronId: 'mehmet',
  emailStatus: null,
  emailTo: null,
  emailError: null,
  version: 5,
  ...over,
})

async function put(list: AppNotification[]) {
  await db.notifications.bulkPut(list)
  await db.serverNotifications.bulkPut(list)
}

const settingsApi = {
  'GET /api/auth/me': { status: 200, body: AYSE },
  'GET /api/notifications/settings': {
    status: 200,
    body: { emailReminders: false, pushPublicKey: 'BKey', pushOnThisDevice: false },
  },
  'GET /api/dev/clock': { status: 200, body: { enabled: false } },
}

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  await setPolicy()
  await goTo('2026-11-13')
  mockApi(settingsApi)
})

describe('the notification list (FR-53)', () => {
  it('shows the unread number and opens the notification it is about', async () => {
    await put([
      note('n1'),
      note('n2', {
        type: 'OVERDUE',
        message: 'Sapiens (copy 1) lent to Elif Şahin is 1 day overdue (due 12.11.2026).',
        createdOn: '2026-11-13T10:00:00Z',
        link: '/patrons/elif',
      }),
      note('n3', { type: 'LOW_STOCK', message: 'Low stock: “Dune” has 0 available copies (threshold 1).', read: true, createdOn: '2026-11-10T09:00:00Z' }),
    ])
    const { router } = renderApp('/')
    const bell = await screen.findByTestId('notification-bell')
    await waitFor(() => expect(bell).toHaveAccessibleName('Notifications (2 unread)'))
    await userEvent.click(bell)

    const list = await screen.findByTestId('notification-list')
    const rows = within(list).getAllByTestId('notification-row')
    // newest first
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('1 day overdue'),
      expect.stringContaining('due in 2 days'),
      expect.stringContaining('Low stock'),
    ])
    expect(screen.getByTestId('unread-count')).toHaveTextContent('2 unread')

    await userEvent.click(rows[1])
    await waitFor(() => expect(router.state.location.pathname).toBe('/patrons/mehmet'))
    expect(await db.notifications.get('n1')).toMatchObject({ read: true })
    const [cmd] = await db.outbox.toArray()
    expect(cmd).toMatchObject({ type: 'MarkNotificationsRead', payload: { ids: ['n1'] } })
    await waitFor(() => expect(bell).toHaveAccessibleName('Notifications (1 unread)'))
  })

  it('marks all as read', async () => {
    await put([note('n1'), note('n2', { createdOn: '2026-11-13T10:00:00Z' })])
    renderApp('/')
    await userEvent.click(await screen.findByTestId('notification-bell'))
    await userEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }))
    await waitFor(async () => expect((await db.notifications.toArray()).every((n) => n.read)).toBe(true))
    await waitFor(() => expect(screen.queryByTestId('unread-count')).not.toBeInTheDocument())
  })

  it('shows a notification that arrives while the app is open', async () => {
    await db.setMeta('lastVersion', 7) // the device has the library already
    renderApp('/loans') // (the dashboard lists the newest notifications as well)
    await userEvent.click(await screen.findByTestId('notification-bell'))
    expect(await screen.findByTestId('no-notifications')).toBeInTheDocument()
    await put([note('n9', { type: 'RESERVATION_READY', message: 'Dune (copy 1) is held for Zeynep Ak until 22.11.2026.' })])
    // in the list and briefly at the edge of the screen
    await waitFor(() => expect(screen.getAllByText('Dune (copy 1) is held for Zeynep Ak until 22.11.2026.')).toHaveLength(2))

    // several at once: one message
    await put([
      note('n10', { type: 'OVERDUE', createdOn: '2026-11-13T11:00:00Z' }),
      note('n11', { type: 'LOW_STOCK', createdOn: '2026-11-13T11:00:01Z' }),
    ])
    expect(await screen.findByText('2 new notifications')).toBeInTheDocument()
    expect(screen.getByText('Low stock · Overdue – open the bell to see them.')).toBeInTheDocument()
  })

  it('the first download to a new device does not announce the old notifications (step 16)', async () => {
    const old = note('n1', { type: 'MILESTONE', message: 'You passed 50 % of “The Name of the Wind” (367 of 662 pages).' })
    let pulls = 0
    mockApi({
      ...settingsApi,
      'GET /api/sync/pull': () => ({
        status: 200,
        body:
          pulls++ === 0
            ? { changes: [{ type: 'notification', id: 'n1', version: 3, deleted: false, data: old }], latestVersion: 3, hasMore: false }
            : {
                changes: [{ type: 'notification', id: 'n2', version: 4, deleted: false, data: note('n2', { message: 'Dune (copy 1) is held for Zeynep Ak until 22.11.2026.', type: 'RESERVATION_READY' }) }],
                latestVersion: 4,
                hasMore: false,
              },
      }),
    })
    renderApp('/loans')
    await userEvent.click(await screen.findByTestId('notification-bell'))
    // in the list, but no box at the edge of the screen
    expect(await screen.findAllByText(old.message)).toHaveLength(1)
    await new Promise((r) => setTimeout(r, 300))
    expect(screen.getAllByText(old.message)).toHaveLength(1)
  })

  it('tells what happened to the reminder e-mail (FR-54, UC-16 5a)', () => {
    expect(emailNote({ emailStatus: 'SENT', emailTo: 'mehmet@example.com', emailError: null })).toBe(
      'Reminder e-mailed to mehmet@example.com',
    )
    expect(emailNote({ emailStatus: 'FAILED', emailTo: 'mehmet@example.com', emailError: 'Connection refused' })).toBe(
      'The reminder e-mail to mehmet@example.com could not be sent (Connection refused)',
    )
    expect(emailNote({ emailStatus: 'NO_ADDRESS', emailTo: null, emailError: null })).toBe(
      'No reminder e-mail: the patron has no e-mail address',
    )
    expect(emailNote({ emailStatus: null, emailTo: null, emailError: null })).toBeNull()
  })

  it('is in the header on phones', async () => {
    setScreen('phone')
    await put([note('n1')])
    renderApp('/')
    expect(await screen.findByTestId('notification-bell')).toBeInTheDocument()
  })
})

describe('notification settings (FR-53, FR-54)', () => {
  it('turns the e-mail reminders on; tells when the browser cannot show notifications', async () => {
    let saved: unknown = null
    mockApi({
      ...settingsApi,
      'PUT /api/notifications/settings': (body) => {
        saved = body
        return { status: 200, body: { emailReminders: true, pushPublicKey: 'BKey', pushOnThisDevice: false } }
      },
    })
    renderApp('/settings')
    const card = await screen.findByTestId('notifications-card')
    // jsdom has no push manager
    expect(await within(card).findByTestId('push-state')).toHaveTextContent('not supported')
    const toggle = within(card).getByRole('switch', { name: /E-mail reminders to patrons/ })
    await waitFor(() => expect(toggle).toBeEnabled())
    await userEvent.click(toggle)
    await waitFor(() => expect(toggle).toBeChecked())
    expect(saved).toEqual({ emailReminders: true })
  })

  it('turns the reading reminders off (FR-74: where reading reminders are enabled)', async () => {
    let saved: unknown = null
    const on = { emailReminders: false, readingReminders: true, pushPublicKey: 'BKey', pushOnThisDevice: false }
    mockApi({
      ...settingsApi,
      'GET /api/notifications/settings': { status: 200, body: on },
      'PUT /api/notifications/settings': (body) => {
        saved = body
        return { status: 200, body: { ...on, readingReminders: false } }
      },
    })
    renderApp('/settings')
    const card = await screen.findByTestId('notifications-card')
    const toggle = within(card).getByRole('switch', { name: /Reading reminders/ })
    await waitFor(() => expect(toggle).toBeChecked())
    await userEvent.click(toggle)
    await waitFor(() => expect(toggle).not.toBeChecked())
    expect(saved).toEqual({ readingReminders: false })
  })
})
