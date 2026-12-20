import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { addDays } from '../loans/loanRules'
import { localToday, setClockOffset } from '../lib/clock'
import { db } from '../sync/db'
import { useToday } from './useToday'

beforeEach(async () => {
  await db.wipe()
  setClockOffset(0)
})

// Regression (step 7, found by the e2e test): after a reload, a screen could be drawn before the synchronisation had
// set the developer clock, and kept the real date (the patron page did not show "Blocked").
it('uses the developer clock stored on the device even before the synchronisation has set it', async () => {
  const real = localToday()
  await db.setMeta('clockOffset', 6 * 86400)
  const { result } = renderHook(() => useToday())
  await waitFor(() => expect(result.current).toBe(addDays(real, 6)))
})

it('follows a new date from the server', async () => {
  const real = localToday()
  const { result } = renderHook(() => useToday())
  await waitFor(() => expect(result.current).toBe(real))
  await db.setMeta('clockOffset', 86400)
  await waitFor(() => expect(result.current).toBe(addDays(real, 1)))
})
