import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Me } from '../../auth/types'
import { db } from '../../sync/db'
import { patron, put, setPolicy } from '../../test/library'
import { AYSE, apiError, mockApi, renderApp, setScreen } from '../../test/render'
import type { MyAccount, PatronItem } from './patronApi'

// Patron self-service (FR-8, UC-20, UC-10 and UC-11 by a patron, NFR-33) on the device

const MEHMET: Me = {
  user: { id: 'u-mehmet', name: 'Mehmet Kaya', email: 'mehmet@example.com' },
  library: { id: 'l1', name: "Ayşe's library" },
  session: { id: 's9', deviceName: 'Chrome on Android' },
  role: 'PATRON',
  patron: { id: 'mehmet' },
}

const account = (over: Partial<MyAccount> = {}): MyAccount => ({
  name: 'Mehmet Kaya',
  email: 'mehmet@example.com',
  status: 'ACTIVE',
  libraryName: "Ayşe's library",
  blocked: false,
  blockedBecause: null,
  loans: [
    {
      id: 'loan1',
      mediaItemId: 'dune',
      title: 'Dune',
      copy: 'copy 1',
      loanDate: '2026-11-01',
      dueDate: '2026-11-15',
      renewalCount: 0,
      maxRenewals: 2,
      overdue: false,
      daysOverdue: 0,
      canRenew: true,
      renewRefusal: null,
      renewHint: null,
      dueAfterRenewal: '2026-11-29',
    },
    {
      id: 'loan2',
      mediaItemId: 'solaris',
      title: 'Solaris',
      copy: 'copy 2',
      loanDate: '2026-10-20',
      dueDate: '2026-11-03',
      renewalCount: 2,
      maxRenewals: 2,
      overdue: true,
      daysOverdue: 9,
      canRenew: false,
      renewRefusal: 'This loan has been renewed the maximum number of times (2).',
      renewHint: 'Please return it by 03.11.2026.',
      dueAfterRenewal: null,
    },
  ],
  reservations: [
    {
      id: 'res1',
      mediaItemId: 'inter',
      title: 'Interstellar',
      status: 'WAITING',
      position: 2,
      requestDate: '2026-11-10',
      holdExpiryDate: null,
    },
    {
      id: 'res2',
      mediaItemId: 'hobbit',
      title: 'The Hobbit',
      status: 'READY',
      position: 0,
      requestDate: '2026-11-05',
      holdExpiryDate: '2026-11-14',
    },
  ],
  fines: [
    { id: 'f1', description: 'Late return of Solaris (copy 1)', amount: 8, outstanding: 6, status: 'PARTIALLY_PAID', issueDate: '2026-10-01' },
  ],
  owed: 6,
  owedText: '6,00 TL',
  ...over,
})

beforeEach(async () => {
  setScreen('phone')
  localStorage.clear()
  await db.wipe()
})
afterEach(() => vi.unstubAllGlobals())

describe('UC-20 View My Account (FR-8)', () => {
  it('a patron lands on the own account; the library is not downloaded', async () => {
    const { calls, } = mockApi({
      'GET /api/auth/me': { status: 200, body: MEHMET },
      'GET /api/patron/account': { status: 200, body: account() },
    })
    const { router } = renderApp('/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/my'))
    const loans = await screen.findAllByTestId('my-loan')
    expect(loans[0]).toHaveTextContent('DuneDue 15.11.2026copy 1 · lent 01.11.2026 · renewed 0 of 2 times')
    expect(loans[1]).toHaveTextContent('Due 03.11.2026 – 9 days overdue')
    expect(within(loans[1]).getByTestId('renew-refusal')).toHaveTextContent(
      'Cannot be renewed: This loan has been renewed the maximum number of times (2). Please return it by 03.11.2026.',
    )
    const reservations = screen.getAllByTestId('my-reservation')
    expect(reservations[0]).toHaveTextContent('Number 2 in the queue')
    expect(reservations[1]).toHaveTextContent('Held for you until 14.11.2026 – collect it at the library.')
    expect(screen.getByTestId('my-owed')).toHaveTextContent('6,00 TL to pay')
    expect(screen.getByTestId('my-fine')).toHaveTextContent('Late return of Solaris (copy 1)')
    // NFR-33: no download of the library to the device of a patron
    expect(calls.some((c) => c.key.startsWith('GET /api/sync'))).toBe(false)
    // and the pages of the librarian lead back to the own account
    await router.navigate('/patrons')
    await waitFor(() => expect(router.state.location.pathname).toBe('/my'))
  })

  it('renews a loan (UC-10) and cancels a reservation (UC-11 3a)', async () => {
    let renewed = false
    const { calls } = mockApi({
      'GET /api/auth/me': { status: 200, body: MEHMET },
      'GET /api/patron/account': () => ({
        status: 200,
        body: renewed
          ? account({ loans: [{ ...account().loans[0], dueDate: '2026-11-29', renewalCount: 1 }] })
          : account(),
      }),
      'POST /api/patron/loans/loan1/renew': () => {
        renewed = true
        return { status: 204 }
      },
      'POST /api/patron/reservations/res1/cancel': { status: 204 },
    })
    renderApp('/my')
    const [dune] = await screen.findAllByTestId('my-loan')
    await userEvent.click(within(dune).getByRole('button', { name: 'Renew' }))
    expect(await screen.findByText('“Dune” is now due on 29.11.2026.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByTestId('my-loan')[0]).toHaveTextContent('Due 29.11.2026'))

    await userEvent.click(within(screen.getAllByTestId('my-reservation')[0]).getByRole('button', { name: 'Cancel' }))
    const confirm = await screen.findByRole('dialog', { name: 'Cancel the reservation of “Interstellar”?' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel reservation' }))
    await waitFor(() => expect(calls.some((c) => c.key === 'POST /api/patron/reservations/res1/cancel')).toBe(true))
  })

  it('a librarian does not see the pages of a patron', async () => {
    mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
    const { router } = renderApp('/my')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})

describe('the catalog for a patron (UC-6, UC-11)', () => {
  const item = (over: Partial<PatronItem> = {}): PatronItem => ({
    id: 'inter',
    kind: 'DVD',
    title: 'Interstellar',
    creator: 'Christopher Nolan',
    year: 2014,
    genre: 'Science fiction',
    publisher: null,
    pages: null,
    runtimeMinutes: 169,
    language: null,
    isbn: null,
    synopsis: 'A team travels through a wormhole.',
    coverImage: null,
    metadataSource: 'OMDB',
    copies: [{ number: 1, status: 'On loan' }],
    available: 0,
    waiting: 0,
    myReservation: null,
    myLoanDueDate: null,
    canReserve: true,
    reserveRefusal: null,
    reserveHint: null,
    ...over,
  })

  it('searches, opens an item without data of other patrons and reserves it', async () => {
    let reserved = false
    const { calls } = mockApi({
      'GET /api/auth/me': { status: 200, body: MEHMET },
      'GET /api/patron/catalog': {
        status: 200,
        body: {
          items: [{ id: 'inter', kind: 'DVD', title: 'Interstellar', creator: 'Christopher Nolan', year: 2014, coverImage: null, copies: 1, available: 0 }],
          total: 1,
        },
      },
      'GET /api/patron/catalog/inter': () => ({
        status: 200,
        body: reserved
          ? item({
              canReserve: false,
              waiting: 1,
              myReservation: { id: 'r9', mediaItemId: 'inter', title: 'Interstellar', status: 'WAITING', position: 1, requestDate: '2026-11-12', holdExpiryDate: null },
            })
          : item(),
      }),
      'POST /api/patron/reservations': () => {
        reserved = true
        return {
          status: 200,
          body: { id: 'r9', mediaItemId: 'inter', title: 'Interstellar', status: 'WAITING', position: 1, requestDate: '2026-11-12', holdExpiryDate: null },
        }
      },
    })
    renderApp('/my/catalog')
    await userEvent.type(await screen.findByLabelText('Search the catalog'), 'inter')
    await waitFor(() => expect(calls.some((c) => c.key === 'GET /api/patron/catalog')).toBe(true))
    const found = await screen.findByTestId('patron-item')
    expect(found).toHaveTextContent('InterstellarChristopher Nolan · 2014DVDNone available')
    await userEvent.click(found)

    const availability = await screen.findByTestId('patron-availability')
    expect(within(availability).getByTestId('patron-copy')).toHaveTextContent('Copy 1: On loan')
    expect(screen.getByText('A team travels through a wormhole.')).toBeInTheDocument()
    await userEvent.click(within(availability).getByRole('button', { name: 'Reserve' }))
    expect(await screen.findByText(/You are number 1 in the queue for “Interstellar”/)).toBeInTheDocument()
    expect(await screen.findByTestId('patron-my-reservation')).toHaveTextContent('You reserved it: number 1 in the queue.')
    expect(calls.find((c) => c.key === 'POST /api/patron/reservations')!.body).toEqual({ mediaItemId: 'inter' })
  })

  it('says why an item cannot be reserved (FR-37)', async () => {
    mockApi({
      'GET /api/auth/me': { status: 200, body: MEHMET },
      'GET /api/patron/catalog/inter': {
        status: 200,
        body: item({
          available: 1,
          copies: [{ number: 1, status: 'Available' }],
          canReserve: false,
          reserveRefusal: 'A copy of “Interstellar” is available.',
          reserveHint: 'Ask the librarian to lend it to you.',
        }),
      },
    })
    renderApp('/my/catalog/inter')
    expect(await screen.findByTestId('reserve-refusal')).toHaveTextContent(
      'A copy of “Interstellar” is available. Ask the librarian to lend it to you.',
    )
    expect(screen.queryByRole('button', { name: 'Reserve' })).not.toBeInTheDocument()
  })
})

describe('the invitation (FR-8)', () => {
  it('the patron chooses a password and sees the own account', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': apiError(401, 'UNAUTHENTICATED', 'You are not logged in.', 'Log in.'),
      'GET /api/auth/invitation': { status: 200, body: { name: 'Mehmet Kaya', email: 'mehmet@example.com', libraryName: "Ayşe's library" } },
      'POST /api/auth/accept-invitation': { status: 200, body: MEHMET },
      'GET /api/patron/account': { status: 200, body: account({ loans: [], reservations: [], fines: [], owed: 0 }) },
    })
    const { router } = renderApp('/accept-invitation?token=abc')
    expect(await screen.findByText(/Welcome,/)).toHaveTextContent('Welcome, Mehmet Kaya. Your login is mehmet@example.com.')
    await userEvent.type(screen.getByLabelText(/^Password/), 'mehmet-pass-1')
    await userEvent.type(screen.getByLabelText(/^Repeat password/), 'mehmet-pass-1')
    await userEvent.click(screen.getByRole('button', { name: 'Create my login' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/my'))
    expect(await screen.findByText('You have nothing on loan.')).toBeInTheDocument()
    expect(calls.find((c) => c.key === 'POST /api/auth/accept-invitation')!.body).toMatchObject({
      token: 'abc',
      password: 'mehmet-pass-1',
    })
  })

  it('an expired invitation says what to do (NFR-2)', async () => {
    mockApi({
      'GET /api/auth/me': apiError(401, 'UNAUTHENTICATED', 'You are not logged in.', 'Log in.'),
      'GET /api/auth/invitation': apiError(410, 'TOKEN_EXPIRED', 'This invitation has expired.', 'Ask the librarian to send a new invitation.'),
    })
    renderApp('/accept-invitation?token=old')
    expect(await screen.findByText('This invitation has expired.')).toBeInTheDocument()
    expect(screen.getByText('Ask the librarian to send a new invitation.')).toBeInTheDocument()
  })
})

describe('the librarian invites a patron (FR-8)', () => {
  it('turns self-service on and sends the invitation', async () => {
    setScreen('wide')
    await setPolicy()
    await put({ patrons: [patron('mehmet', 'Mehmet Kaya')] })
    let state = 'NONE'
    const { calls } = mockApi({
      'GET /api/auth/me': { status: 200, body: AYSE },
      'GET /api/self-service': { status: 200, body: { enabled: true } },
      'GET /api/self-service/patrons/mehmet': () => ({
        status: 200,
        body: { state, email: state === 'NONE' ? null : 'mehmet@example.com', invitedAt: null, lastLoginAt: null },
      }),
      'POST /api/self-service/patrons/mehmet/invite': () => {
        state = 'INVITED'
        return {
          status: 200,
          body: { state, email: 'mehmet@example.com', invitedAt: '2026-11-12T09:00:00Z', lastLoginAt: null },
        }
      },
    })
    renderApp('/patrons/mehmet')
    const card = await screen.findByTestId('patron-login')
    expect(await within(card).findByText(/An invitation e-mail is sent to mehmet@example.com/)).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Invite' }))
    expect(await within(card).findByTestId('patron-login-state')).toHaveTextContent(
      'Invitation sent to mehmet@example.com on 12.11.2026',
    )
    expect(within(card).getByRole('button', { name: 'Send again' })).toBeInTheDocument()
    expect(calls.some((c) => c.key === 'POST /api/self-service/patrons/mehmet/invite')).toBe(true)
  })
})
