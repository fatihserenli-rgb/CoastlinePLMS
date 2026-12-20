import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/http'

/** Answers of /api/patron (server: PatronPortalControl) – patron self-service, FR-8. */

export interface MyLoan {
  id: string
  mediaItemId: string
  title: string
  copy: string
  loanDate: string
  dueDate: string
  renewalCount: number
  maxRenewals: number
  overdue: boolean
  daysOverdue: number
  canRenew: boolean
  renewRefusal: string | null
  renewHint: string | null
  dueAfterRenewal: string | null
}

export interface MyReservation {
  id: string
  mediaItemId: string
  title: string
  status: 'WAITING' | 'READY' | 'FULFILLED' | 'CANCELLED' | 'EXPIRED'
  position: number
  requestDate: string
  holdExpiryDate: string | null
}

export interface MyFine {
  id: string
  description: string
  amount: number
  outstanding: number
  status: string
  issueDate: string
}

export interface MyAccount {
  name: string
  email: string | null
  status: 'ACTIVE' | 'DEACTIVATED'
  libraryName: string
  blocked: boolean
  blockedBecause: string | null
  loans: MyLoan[]
  reservations: MyReservation[]
  fines: MyFine[]
  owed: number
  owedText: string
}

export interface CatalogEntry {
  id: string
  kind: 'BOOK' | 'DVD'
  title: string
  creator: string
  year: number | null
  coverImage: string | null
  copies: number
  available: number
}

export interface PatronItem {
  id: string
  kind: 'BOOK' | 'DVD'
  title: string
  creator: string
  year: number | null
  genre: string | null
  publisher: string | null
  pages: number | null
  runtimeMinutes: number | null
  language: string | null
  isbn: string | null
  synopsis: string | null
  coverImage: string | null
  metadataSource: 'GOOGLE_BOOKS' | 'OMDB' | null
  copies: { number: number; status: string }[]
  available: number
  waiting: number
  myReservation: MyReservation | null
  myLoanDueDate: string | null
  canReserve: boolean
  reserveRefusal: string | null
  reserveHint: string | null
}

/** Loads an answer of the server (the patron view needs the connection); {@code reload} asks again. */
export function usePatronApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!path) return
    let cancelled = false
    api<T>(path)
      .then((d) => {
        if (!cancelled) {
          setData(d)
          setError(null)
        }
      })
      .catch((e: unknown) => !cancelled && setError(e))
    return () => {
      cancelled = true
    }
  }, [path, version])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data, error, reload }
}
