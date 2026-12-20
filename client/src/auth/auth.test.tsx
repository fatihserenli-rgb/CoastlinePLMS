import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AYSE, apiError, mockApi, renderApp, setScreen } from '../test/render'
import { describeDevice } from './device'
import { cacheSession } from './localData'
import { db } from '../sync/db'

const NOT_LOGGED_IN = apiError(401, 'UNAUTHENTICATED', 'You are not logged in.', 'Log in.')

beforeEach(() => {
  setScreen('wide')
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

async function fillLogin(email: string, password: string) {
  await userEvent.type(await screen.findByLabelText(/E-mail address/), email)
  await userEvent.type(screen.getByLabelText(/^Password/), password)
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
}

describe('access to the library (FR-1)', () => {
  it('sends a visitor who is not logged in to the login page and back after login', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': NOT_LOGGED_IN,
      'POST /api/auth/login': { status: 200, body: AYSE },
    })
    const { router } = renderApp('/settings')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')

    await fillLogin('ayse@example.com', 'secret-123')
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))

    const login = calls.find((c) => c.key === 'POST /api/auth/login')!
    expect(login.body).toMatchObject({ email: 'ayse@example.com', password: 'secret-123' })
    expect(login.headers['X-PLMS-Client']).toBe('web')
  })

  it('opens the app offline with the data of the last login on this device', async () => {
    cacheSession(AYSE)
    mockApi({ 'GET /api/auth/me': 'network-error' })
    renderApp('/')
    expect(await screen.findByText(/Ayşe/, { selector: 'h2' })).toBeInTheDocument()
  })

  it('without a previous login, offline shows the login page', async () => {
    mockApi({ 'GET /api/auth/me': 'network-error' })
    renderApp('/')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })
})

describe('e-mail confirmation (UC-21 step 5)', () => {
  it('stays logged in when the first "who is logged in?" answer arrives late', async () => {
    mockApi({
      // the server answers the first question slowly: nobody was logged in when it was asked
      'GET /api/auth/me': { ...NOT_LOGGED_IN, delayMs: 400 },
      'POST /api/auth/verify-email': { status: 200, body: AYSE },
    })
    const { router } = renderApp('/verify-email?token=abc')
    expect(await screen.findByTestId('verified')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 600))
    expect(router.state.location.pathname).toBe('/verify-email')
    await userEvent.click(screen.getByRole('button', { name: 'Open my library' }))
    expect(await screen.findByText(/Ayşe/, { selector: 'h2' })).toBeInTheDocument()
  })

  it('stays logged in when the confirmation arrives while the "not logged in" answer is being handled (step 16)', async () => {
    // the 401 answer comes first; while the device counts its unsent changes, the confirmation logs the user in
    const where = db.outbox.where.bind(db.outbox)
    const slow = vi.spyOn(db.outbox, 'where').mockImplementation(((index: string) => {
      const clause = where(index)
      return {
        equals: (value: string) => {
          const collection = clause.equals(value)
          return { count: () => new Promise((r) => setTimeout(r, 150)).then(() => collection.count()) }
        },
      }
    }) as unknown as typeof db.outbox.where)
    mockApi({
      'GET /api/auth/me': NOT_LOGGED_IN,
      'POST /api/auth/verify-email': { status: 200, body: AYSE, delayMs: 30 },
    })
    renderApp('/verify-email?token=abc')
    expect(await screen.findByTestId('verified')).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 400))
    await userEvent.click(screen.getByRole('button', { name: 'Open my library' }))
    expect(await screen.findByText(/Ayşe/, { selector: 'h2' })).toBeInTheDocument()
    slow.mockRestore()
  })
})

describe('login page (UC-1)', () => {
  it('shows the cause and the next step of an error (NFR-2)', async () => {
    mockApi({
      'GET /api/auth/me': NOT_LOGGED_IN,
      'POST /api/auth/login': apiError(401, 'INVALID_CREDENTIALS', 'The e-mail address or the password is wrong.',
        'Check both and try again.'),
    })
    renderApp('/login')
    await fillLogin('ayse@example.com', 'wrong-pass')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The e-mail address or the password is wrong.')
    expect(alert).toHaveTextContent('Check both and try again.')
  })

  it('counts down while login is blocked after three wrong passwords (FR-2)', async () => {
    mockApi({
      'GET /api/auth/me': NOT_LOGGED_IN,
      'POST /api/auth/login': apiError(429, 'LOGIN_BLOCKED', 'Too many wrong passwords.', 'Wait.', {
        retryAfterSeconds: 60,
      }),
    })
    renderApp('/login')
    await fillLogin('ayse@example.com', 'wrong-pass')
    expect(await screen.findByText(/Login is blocked for 60 more seconds/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled()
  })

  it('offers to send the confirmation e-mail again for an unconfirmed address', async () => {
    const { calls } = mockApi({
      'GET /api/auth/me': NOT_LOGGED_IN,
      'POST /api/auth/login': apiError(403, 'EMAIL_NOT_VERIFIED', 'Your e-mail address is not confirmed yet.', 'Open the link.'),
      'POST /api/auth/resend-verification': { status: 202, body: { message: 'sent' } },
    })
    renderApp('/login')
    await fillLogin('ayse@example.com', 'secret-123')
    await userEvent.click(await screen.findByRole('button', { name: 'Send the confirmation e-mail again' }))
    await waitFor(() => expect(calls.some((c) => c.key === 'POST /api/auth/resend-verification')).toBe(true))
    expect(await screen.findByText('E-mail sent')).toBeInTheDocument()
  })
})

describe('registration (UC-21)', () => {
  beforeEach(() => {
    mockApi({
      'GET /api/auth/me': NOT_LOGGED_IN,
      'POST /api/auth/register': { status: 201, body: { email: 'ayse@example.com' } },
    })
  })

  it('checks the entries before sending them', async () => {
    renderApp('/register')
    await userEvent.type(await screen.findByLabelText(/^Name/), 'Ayşe')
    await userEvent.type(screen.getByLabelText(/E-mail address/), 'ayse@example.com')
    await userEvent.type(screen.getByLabelText(/^Password/), 'short')
    await userEvent.type(screen.getByLabelText(/Repeat password/), 'other')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('The passwords do not match')).toBeInTheDocument()
  })

  it('asks the user to confirm the e-mail address after registration', async () => {
    renderApp('/register')
    await userEvent.type(await screen.findByLabelText(/^Name/), 'Ayşe Yılmaz')
    await userEvent.type(screen.getByLabelText(/E-mail address/), 'ayse@example.com')
    await userEvent.type(screen.getByLabelText(/^Password/), 'secret-123')
    await userEvent.type(screen.getByLabelText(/Repeat password/), 'secret-123')
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByTestId('check-mailbox')).toHaveTextContent('ayse@example.com')
  })
})

describe('device description', () => {
  it('names browser and platform', () => {
    const chromeWin =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
    const safariIphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    expect(describeDevice(chromeWin, false)).toEqual({ deviceName: 'Chrome on Windows', platform: 'Windows' })
    expect(describeDevice(safariIphone, true)).toEqual({ deviceName: 'PLMS app on iOS', platform: 'iOS' })
  })
})
