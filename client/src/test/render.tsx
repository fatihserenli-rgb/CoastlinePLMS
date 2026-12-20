import { mergeThemeOverrides, MantineProvider, Popover } from '@mantine/core'
import { ModalsProvider } from '@mantine/modals'
import { Notifications } from '@mantine/notifications'
import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { vi } from 'vitest'
import { routes } from '../app/routes'
import { AuthProvider } from '../auth/AuthContext'
import type { Me } from '../auth/types'
import { SyncProvider } from '../sync/SyncProvider'
import { theme } from '../theme'

/**
 * jsdom has no layout: every element has the size 0, so dropdowns (Select, Menu) would be hidden as "detached" from
 * their input. The tests turn that check off.
 */
const testTheme = mergeThemeOverrides(theme, {
  components: { Popover: Popover.extend({ defaultProps: { hideDetached: false } }) },
})

/** Renders the whole application at the given address. */
export function renderApp(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const result = render(
    <MantineProvider theme={testTheme}>
      <Notifications />
      <ModalsProvider>
        <AuthProvider>
          <SyncProvider>
            <RouterProvider router={router} />
          </SyncProvider>
        </AuthProvider>
      </ModalsProvider>
    </MantineProvider>,
  )
  return { ...result, router }
}

let screenKind: 'wide' | 'phone' = 'wide'
const mediaListeners = new Set<{ query: string; listener: (e: { matches: boolean }) => void }>()
const matchesQuery = (query: string) => screenKind === 'wide' && query.includes('min-width')

/** Makes matchMedia report a wide screen (side menu) or a phone (bottom bar). */
export function setScreen(kind: 'wide' | 'phone') {
  screenKind = kind
  mediaListeners.clear()
  window.matchMedia = ((query: string) => ({
    get matches() {
      return matchesQuery(query)
    },
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_: string, listener: (e: { matches: boolean }) => void) => mediaListeners.add({ query, listener }),
    removeEventListener: (_: string, listener: (e: { matches: boolean }) => void) =>
      mediaListeners.forEach((l) => l.listener === listener && mediaListeners.delete(l)),
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

/** The window is resized (or the device turned) while the app is open: the media queries change. */
export function resizeScreen(kind: 'wide' | 'phone') {
  screenKind = kind
  mediaListeners.forEach(({ query, listener }) => listener({ matches: matchesQuery(query) }))
}

export const AYSE: Me = {
  user: { id: 'u1', name: 'Ayşe Yılmaz', email: 'ayse@example.com' },
  library: { id: 'l1', name: "Ayşe's library" },
  session: { id: 's1', deviceName: 'Chrome on Windows' },
}

type Reply = { status: number; body?: unknown; delayMs?: number; headers?: Record<string, string> } | 'network-error'
type Handler = Reply | ((body: unknown) => Reply)

/**
 * Replaces fetch with a fake server. Keys are "METHOD /path", e.g. "POST /api/auth/login".
 * Unknown requests fail like an unreachable server.
 */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: { key: string; body: unknown; headers: Record<string, string> }[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString()
    const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0]
    const key = `${init?.method ?? 'GET'} ${path}`
    // JSON bodies are parsed; files and texts sent as they are (backup, CSV) are kept
    const body = typeof init?.body === 'string' ? parseOrText(init.body) : (init?.body ?? undefined)
    calls.push({ key, body, headers: (init?.headers ?? {}) as Record<string, string> })
    const handler = handlers[key]
    const reply = typeof handler === 'function' ? handler(body) : handler
    if (!reply || reply === 'network-error') throw new TypeError('Failed to fetch')
    if (reply.delayMs) {
      // like a real fetch, a slow answer is given up when the signal fires (timeouts, NFR-10)
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, reply.delayMs)
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          reject(init.signal!.reason)
        })
      })
    }
    return new Response(reply.body === undefined || reply.status === 204 ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: reply.headers,
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { calls }
}

function parseOrText(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** An API error answer as the server sends it. */
export function apiError(status: number, code: string, message: string, hint: string, details = {}) {
  return { status, body: { code, message, hint, details } }
}
