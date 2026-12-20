import { createContext, useContext } from 'react'
import type { Me } from './types'

export type AuthState =
  | { status: 'loading' }
  /**
   * reason 'logout': the user logged out on this device, so the login page opens without "next". 'signed-out': the
   * device was signed out from another device (UC-24) and its data removed. 'kept': the session ended but unsent
   * changes of this device are kept until the same account logs in again (NFR-6); {@code pending} says how many.
   */
  | { status: 'anonymous'; reason?: 'logout' | 'signed-out' | 'kept' | 'deleted'; pending?: number }
  /** offline: the server could not be asked; the data of the last login on this device is used. */
  | { status: 'authenticated'; me: Me; offline: boolean }

export interface AuthContextValue {
  state: AuthState
  login(email: string, password: string): Promise<void>
  verifyEmail(token: string): Promise<void>
  /** FR-8: a patron chooses a password with the link of the invitation and is logged in. */
  acceptInvitation(token: string, password: string): Promise<void>
  logout(): Promise<void>
  /** NFR-26: deletes the account with the library and all its data (the password confirms it). */
  deleteAccount(password: string): Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

/** The logged-in user; only for components below <RequireAuth>. */
export function useMe(): Me {
  const { state } = useAuth()
  if (state.status !== 'authenticated') throw new Error('useMe used without a logged-in user')
  return state.me
}
