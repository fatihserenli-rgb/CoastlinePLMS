import type { ReactNode } from 'react'
import { Center, Loader } from '@mantine/core'
import { Navigate, useLocation, useSearchParams } from 'react-router'
import { useAuth } from './useAuth'

/** Shows its content only to a logged-in user; others are sent to the login page (FR-1). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth()
  const location = useLocation()
  if (state.status === 'loading') return <FullPageLoader />
  if (state.status === 'anonymous') {
    if (state.reason === 'logout' || state.reason === 'deleted') return <Navigate to="/login" replace />
    const next = location.pathname + location.search
    return <Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} replace />
  }
  return <>{children}</>
}

/** FR-8, NFR-33: the library is for the librarian; a patron is sent to the own account, and the other way round. */
export function RequireRole({ role, children }: { role: 'LIBRARIAN' | 'PATRON'; children: ReactNode }) {
  const { state } = useAuth()
  if (state.status !== 'authenticated') return <>{children}</>
  const patron = state.me.role === 'PATRON'
  if (role === 'LIBRARIAN' && patron) return <Navigate to="/my" replace />
  if (role === 'PATRON' && !patron) return <Navigate to="/" replace />
  return <>{children}</>
}

/**
 * Pages such as login and registration are not shown to a logged-in user. After a login the user goes on to the
 * page they wanted to open (?next=…).
 */
export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const { state } = useAuth()
  const [params] = useSearchParams()
  if (state.status === 'loading') return <FullPageLoader />
  if (state.status === 'authenticated') {
    const next = params.get('next')
    // only addresses inside the app ("/x", not "//other-site")
    return <Navigate to={next && /^\/(?!\/)/.test(next) ? next : '/'} replace />
  }
  return <>{children}</>
}

function FullPageLoader() {
  return (
    <Center h="100dvh">
      <Loader />
    </Center>
  )
}
