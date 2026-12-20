import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError, UNAUTHORIZED_EVENT } from '../lib/http'
import { describeDevice } from './device'
import { db } from '../sync/db'
import { cacheSession, clearLocalData, forgetSession, readCachedSession } from './localData'
import type { Me } from './types'
import { AuthContext, type AuthContextValue, type AuthState } from './useAuth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  /**
   * Counts logins and logouts. An answer that was requested before the last login/logout is outdated and must
   * not change the state (e.g. the first "who is logged in?" answer arriving after the e-mail confirmation).
   */
  const changes = useRef(0)
  /** the state as of now, for answers that arrive later */
  const current = useRef<AuthState>(state)
  /** a logout or the deletion of the account is running: 401 answers are expected then */
  const ending = useRef(false)
  useEffect(() => {
    current.current = state
  }, [state])

  const signedIn = useCallback((me: Me) => {
    changes.current++
    cacheSession(me)
    setState({ status: 'authenticated', me, offline: false })
  }, [])

  const signedOut = useCallback(async (reason?: 'logout' | 'signed-out' | 'deleted') => {
    const mine = ++changes.current
    await clearLocalData()
    if (changes.current === mine) {
      const next: AuthState = { status: 'anonymous', reason }
      current.current = next // at once, for 401 answers that arrive before the next render
      setState(next)
    }
  }, [])

  /**
   * The server no longer knows this session. Signed out from another device (UC-24 step 4): the local copy is
   * removed. Otherwise (expired, password changed elsewhere) changes that have not been sent are kept (NFR-6); they are
   * sent after the same account logs in again.
   */
  const sessionEnded = useCallback(
    async (code: string | undefined) => {
      // a late answer after a logout or the deletion of the account must not replace its message
      if (current.current.status === 'anonymous' || ending.current) return
      if (code === 'SIGNED_OUT') return signedOut('signed-out')
      const asked = changes.current
      const pending = await db.outbox.where('state').equals('pending').count()
      // a login in the meantime (e.g. the e-mail confirmation) is newer than this answer (step 16)
      if (changes.current !== asked) return
      if (pending === 0) return signedOut()
      changes.current++
      forgetSession()
      setState({ status: 'anonymous', reason: 'kept', pending })
    },
    [signedOut],
  )

  // Ask the server who is logged in on this device (FR-1).
  useEffect(() => {
    let cancelled = false
    const asked = changes.current
    const outdated = () => cancelled || changes.current !== asked
    api<Me>('/api/auth/me', { quietUnauthorized: true }).then(
      (me) => {
        if (!outdated()) signedIn(me)
      },
      async (e: unknown) => {
        if (outdated()) return
        const cached = readCachedSession()
        if (e instanceof ApiError && e.isNetworkError && cached) {
          setState({ status: 'authenticated', me: cached, offline: true })
        } else if (e instanceof ApiError && e.status === 401) {
          await sessionEnded(e.code)
        } else {
          await signedOut()
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [signedIn, signedOut, sessionEnded])

  // The session was ended elsewhere (another device, password change): go back to the login page.
  useEffect(() => {
    const onUnauthorized = (e: Event) => void sessionEnded((e as CustomEvent<{ code?: string }>).detail?.code)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [sessionEnded])

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      async login(email, password) {
        const me = await api<Me>('/api/auth/login', {
          method: 'POST',
          body: { email, password, ...describeDevice() },
          quietUnauthorized: true,
        })
        signedIn(me)
      },
      async acceptInvitation(token, password) {
        const me = await api<Me>('/api/auth/accept-invitation', {
          method: 'POST',
          body: { token, password, ...describeDevice() },
        })
        signedIn(me)
      },
      async verifyEmail(token) {
        const me = await api<Me>('/api/auth/verify-email', { method: 'POST', body: { token, ...describeDevice() } })
        signedIn(me)
      },
      async logout() {
        // The session must be ended on the server; offline this is not possible (FR-72).
        ending.current = true
        try {
          await api('/api/auth/logout', { method: 'POST', quietUnauthorized: true }).catch((e: unknown) => {
            if (e instanceof ApiError && e.status === 401) return // already logged out on the server
            throw e
          })
          await signedOut('logout')
        } finally {
          ending.current = false
        }
      },
      async deleteAccount(password) {
        ending.current = true
        try {
          await api('/api/auth/delete-account', { method: 'POST', body: { password }, quietUnauthorized: true })
          await signedOut('deleted')
        } finally {
          ending.current = false
        }
      },
    }),
    [state, signedIn, signedOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
