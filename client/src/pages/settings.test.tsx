import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db } from '../sync/db'
import { AYSE, mockApi, renderApp, setScreen } from '../test/render'

beforeEach(async () => {
  setScreen('wide')
  await db.wipe()
})
afterEach(() => vi.unstubAllGlobals())

it('shows the library policy from the device even when the server cannot be reached', async () => {
  await db.policy.put({
    id: 'l1',
    loanPeriodDays: 14,
    maxRenewals: 2,
    borrowingLimit: 5,
    dailyFineRate: 2,
    gracePeriodDays: 1,
    maxFinePerLoan: 50,
    blockingThreshold: 5,
    holdPeriodDays: 3,
    reminderDays: 2,
    readingReminderDays: 7,
  })
  // logged in, but every other request fails (e.g. the database of the server is down)
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
  renderApp('/settings')

  const card = await screen.findByTestId('policy-card')
  expect(await screen.findByText('14 days')).toBeInTheDocument()
  expect(card).toHaveTextContent('2,00 TL')
  expect(card).not.toHaveTextContent(/error|cannot/i)

  // a change of the policy (e.g. from another device) appears without reloading the page
  await db.policy.update('l1', { loanPeriodDays: 21 })
  expect(await screen.findByText('21 days')).toBeInTheDocument()
})

const POLICY = {
  id: 'l1',
  loanPeriodDays: 14,
  maxRenewals: 2,
  borrowingLimit: 5,
  dailyFineRate: 2,
  gracePeriodDays: 1,
  maxFinePerLoan: 50,
  blockingThreshold: 5,
  holdPeriodDays: 3,
  reminderDays: 2,
  readingReminderDays: 7,
}

it('changes the policy on the device and queues only the changed values (UC-18, FR-65, NFR-11)', async () => {
  await db.serverPolicy.put(POLICY)
  await db.policy.put(POLICY)
  mockApi({ 'GET /api/auth/me': { status: 200, body: AYSE } })
  renderApp('/settings')
  const card = await screen.findByTestId('policy-card')
  await userEvent.click(await within(card).findByRole('button', { name: 'Edit' }))

  // UC-18 3a: an invalid value is marked and not saved
  const maxFine = within(card).getByLabelText('Maximum fine per loan')
  await userEvent.clear(maxFine)
  await userEvent.type(maxFine, '1')
  await userEvent.click(within(card).getByRole('button', { name: 'Save policy' }))
  expect(
    await within(card).findByText('The maximum fine per loan cannot be lower than the daily fine.'),
  ).toBeInTheDocument()
  expect(await db.outbox.count()).toBe(0)

  await userEvent.clear(maxFine)
  await userEvent.type(maxFine, '40')
  const loan = within(card).getByLabelText('Loan period')
  await userEvent.clear(loan)
  await userEvent.type(loan, '21')
  await userEvent.click(within(card).getByRole('button', { name: 'Save policy' }))

  expect(await within(card).findByText('21 days')).toBeInTheDocument() // shown at once, also offline
  const [cmd] = await db.outbox.toArray()
  expect(cmd.type).toBe('UpdatePolicy')
  expect(cmd.payload).toEqual({
    id: 'l1',
    changes: { loanPeriodDays: 21, maxFinePerLoan: 40 },
    before: { loanPeriodDays: 14, maxFinePerLoan: 50 }, // FR-81: what the device showed
  })
})
