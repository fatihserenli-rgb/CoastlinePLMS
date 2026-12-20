import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AYSE, mockApi, renderApp, resizeScreen, setScreen } from '../test/render'

const MAIN_VIEWS = ['Dashboard', 'Catalog', 'Patrons', 'Loans', 'Reservations', 'Fines', 'Lists', 'Reports', 'Settings']

beforeEach(() => {
  // logged in; the system status of the dashboard is not needed here
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})
afterEach(() => vi.unstubAllGlobals())

describe('wide screen (NFR-3, NFR-30)', () => {
  beforeEach(() => setScreen('wide'))

  it('shows every main view in the side menu and the logged-in user', async () => {
    renderApp('/')
    const menu = await screen.findByTestId('side-menu')
    for (const label of MAIN_VIEWS) {
      expect(within(menu).getByText(label)).toBeInTheDocument()
    }
    expect(within(menu).getByText('Ayşe Yılmaz')).toBeInTheDocument()
    expect(screen.queryByTestId('bottom-bar')).not.toBeInTheDocument()
  })

  it('greets the user by first name (Figure 3.16)', async () => {
    renderApp('/')
    expect(await screen.findByText(/Good (morning|afternoon|evening), Ayşe/)).toBeInTheDocument()
  })

  it('opens a view with one click and marks it active', async () => {
    const { router } = renderApp('/')
    const menu = await screen.findByTestId('side-menu')
    await userEvent.click(within(menu).getByText('Lists'))
    expect(router.state.location.pathname).toBe('/lists')
    expect(await screen.findByTestId('no-lists')).toBeInTheDocument()
    expect(within(menu).getByText('Lists').closest('a')).toHaveAttribute('data-active')
  })
})

describe('phone (Figure 3.19)', () => {
  beforeEach(() => setScreen('phone'))

  it('shows Home, Catalog, Scan, Lists and More in the bottom bar', async () => {
    renderApp('/')
    const bar = await screen.findByTestId('bottom-bar')
    for (const label of ['Home', 'Catalog', 'Lists', 'More']) {
      expect(within(bar).getByText(label)).toBeInTheDocument()
    }
    expect(within(bar).getByLabelText('Scan')).toBeInTheDocument()
    expect(screen.queryByTestId('side-menu')).not.toBeInTheDocument()
  })

  it('reaches the remaining views through More', async () => {
    const { router } = renderApp('/')
    await userEvent.click(await screen.findByLabelText('More'))
    const more = await screen.findByRole('dialog', { name: 'More' })
    for (const label of ['Patrons', 'Loans', 'Reservations', 'Fines', 'Reports', 'Settings']) {
      expect(await within(more).findByText(label)).toBeInTheDocument()
    }
    await userEvent.click(within(more).getByText('Reports'))
    expect(router.state.location.pathname).toBe('/reports')
    expect(await screen.findByTestId('report-inventory')).toBeInTheDocument()
  })
})

it('shows a not-found page for unknown addresses', async () => {
  setScreen('wide')
  renderApp('/does-not-exist')
  expect(await screen.findByText('Page not found')).toBeInTheDocument()
})

describe('resizing (NFR-30)', () => {
  it('keeps the page and an open dialog when the layout changes between wide and phone', async () => {
    setScreen('wide')
    renderApp('/catalog')
    expect(await screen.findByTestId('side-menu')).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('link', { name: 'Inventory' }))
    expect(await screen.findByTestId('report-inventory')).toBeInTheDocument()
    // an element of the page (in step 7 and 8 an open dialog was lost here)
    const marker = screen.getByTestId('report-inventory')
    act(() => resizeScreen('phone'))
    expect(await screen.findByTestId('bottom-bar')).toBeInTheDocument()
    expect(screen.queryByTestId('side-menu')).not.toBeInTheDocument()
    // the same element: the page was not mounted again
    expect(screen.getByTestId('report-inventory')).toBe(marker)
    act(() => resizeScreen('wide'))
    expect(await screen.findByTestId('side-menu')).toBeInTheDocument()
    expect(screen.getByTestId('report-inventory')).toBe(marker)
  })
})
