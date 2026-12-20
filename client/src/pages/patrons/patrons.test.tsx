import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Patron } from '../../patrons/types'
import { db } from '../../sync/db'
import { AYSE, mockApi, renderApp, setScreen } from '../../test/render'

const patron = (over: Partial<Patron>): Patron => ({
  id: crypto.randomUUID(),
  name: 'x',
  email: null,
  phone: null,
  status: 'ACTIVE',
  registrationDate: '2026-11-01',
  createdAt: '2026-11-01T09:00:00Z',
  updatedAt: '',
  version: 1,
  ...over,
})
const mehmet = patron({ name: 'Mehmet Kaya', email: 'mehmet@example.com', phone: '0532 111 22 33' })
const zeynep = patron({ name: 'Zeynep Ak', email: 'zeynep@example.com' })
const elif = patron({ name: 'Elif Şahin', phone: '0533 444 55 66', status: 'DEACTIVATED' })

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
  for (const p of [mehmet, zeynep, elif]) {
    await db.patrons.put(p)
    await db.serverPatrons.put(p)
  }
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
})

describe('patron list (UC-2 step 1)', () => {
  it('shows the active patrons and finds them by name, e-mail or phone', async () => {
    renderApp('/patrons')
    expect(await screen.findAllByTestId('patron-item')).toHaveLength(2)
    expect(screen.getByTestId('patron-count')).toHaveTextContent('2 active · 1 deactivated')
    await userEvent.type(screen.getByLabelText('Search patrons'), 'zeynep@')
    await waitFor(() => expect(screen.getAllByTestId('patron-item')).toHaveLength(1))
    await userEvent.clear(screen.getByLabelText('Search patrons'))
    await userEvent.type(screen.getByLabelText('Search patrons'), '111 22')
    await waitFor(() => expect(screen.getAllByTestId('patron-item')).toHaveLength(1))
    expect(screen.getByTestId('patron-item')).toHaveTextContent('Mehmet Kaya')
  })

  it('shows deactivated patrons on request; Turkish letters do not matter', async () => {
    renderApp('/patrons?status=ALL&q=sahin')
    const items = await screen.findAllByTestId('patron-item')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Elif Şahin')
    expect(items[0]).toHaveTextContent('Deactivated')
  })
})

describe('new patron (FR-4)', () => {
  it('needs a name and one contact detail, then saves an Active patron', async () => {
    renderApp('/patrons/new')
    await userEvent.type(await screen.findByLabelText(/^Name/), 'Can Demir')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findAllByText('Enter an e-mail address or a phone number (at least one).')).toHaveLength(2)
    expect(await db.outbox.count()).toBe(0)

    await userEvent.type(screen.getByLabelText('Phone number'), '0534 777 88 99')
    expect(screen.queryByText('Enter an e-mail address or a phone number (at least one).')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('heading', { name: 'Can Demir' })).toBeInTheDocument()
    expect(screen.getByTestId('patron-status')).toHaveTextContent('Active')
    const [cmd] = await db.outbox.toArray()
    expect(cmd.type).toBe('AddPatron')
    expect(cmd.payload).toMatchObject({ name: 'Can Demir', email: null, phone: '0534 777 88 99' })
  })

  it('refuses an e-mail address that another patron uses', async () => {
    renderApp('/patrons/new')
    await userEvent.type(await screen.findByLabelText(/^Name/), 'Someone')
    await userEvent.type(screen.getByLabelText('E-mail address'), 'Mehmet@Example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(
      await screen.findByText('Another patron (Mehmet Kaya) already uses the e-mail address mehmet@example.com.'),
    ).toBeInTheDocument()
  })
})

describe('changing and deactivating (FR-5, FR-6)', () => {
  it('sends only the changed details', async () => {
    renderApp(`/patrons/${mehmet.id}/edit`)
    const phone = await screen.findByLabelText('Phone number')
    await userEvent.clear(phone)
    await userEvent.type(phone, '0532 999 00 11')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('heading', { name: 'Mehmet Kaya' })
    const [cmd] = await db.outbox.toArray()
    expect(cmd.payload).toEqual({
      id: mehmet.id,
      changes: { phone: '0532 999 00 11' },
      before: { phone: '0532 111 22 33' }, // FR-81
    })
  })

  it('deactivates after confirmation and reactivates', async () => {
    renderApp(`/patrons/${mehmet.id}`)
    await userEvent.click(await screen.findByRole('button', { name: 'Deactivate' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('The details and the loan history are kept')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(screen.getByTestId('patron-status')).toHaveTextContent('Deactivated'))
    expect(screen.getByTestId('deactivated-note')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Reactivate' }))
    await waitFor(() => expect(screen.getByTestId('patron-status')).toHaveTextContent('Active'))
    expect((await db.outbox.toArray()).map((c) => c.type)).toEqual(['DeactivatePatron', 'ReactivatePatron'])
  })
})
