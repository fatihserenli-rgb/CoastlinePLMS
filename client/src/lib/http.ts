/**
 * Small client for the REST interface of the server (NFR-32). Errors arrive as {@link ApiError} with the
 * cause and a possible next step (NFR-2).
 */

export class ApiError extends Error {
  readonly code: string
  readonly hint: string
  readonly status: number
  readonly details: Record<string, unknown>

  constructor(code: string, message: string, hint: string, status: number, details: Record<string, unknown> = {}) {
    super(message)
    this.code = code
    this.hint = hint
    this.status = status
    this.details = details
  }

  /** True if the server could not be reached at all (offline, server stopped, timeout). */
  get isNetworkError() {
    return this.code === 'NETWORK' || this.code === 'TIMEOUT'
  }
}

/**
 * Fired when the server says that this device is no longer logged in. {@code detail.code}: SIGNED_OUT when it was
 * signed out from another device (UC-24), otherwise UNAUTHENTICATED (session ended or expired).
 */
export const UNAUTHORIZED_EVENT = 'plms:unauthorized'

const TIMEOUT_MS = 10000

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  /** Do not fire UNAUTHORIZED_EVENT on 401 (used by the login check itself). */
  quietUnauthorized?: boolean
  /** default 10 seconds */
  timeoutMs?: number
  /** a file or text sent as it is (backup, CSV), with this content type */
  rawBody?: Blob | string
  contentType?: string
}

export async function api<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (method !== 'GET') {
    // Every change carries this header; the server refuses changes without it (protection against CSRF).
    headers['X-PLMS-Client'] = 'web'
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.rawBody !== undefined) headers['Content-Type'] = options.contentType ?? 'application/octet-stream'

  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers,
      body: options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    })
  } catch (e) {
    if ((e as { name?: string } | null)?.name === 'TimeoutError') {
      const seconds = Math.round((options.timeoutMs ?? TIMEOUT_MS) / 1000)
      throw new ApiError('TIMEOUT', `No answer within ${seconds} seconds.`, 'Try again in a moment.', 0)
    }
    throw new ApiError(
      'NETWORK',
      navigator.onLine ? 'The server cannot be reached.' : 'This device has no internet connection.',
      'Check the connection and try again.',
      0,
    )
  }

  const text = await response.text()
  const data: unknown = text ? safeJson(text) : undefined

  if (!response.ok) {
    const e = (data ?? {}) as { code?: string; message?: string; hint?: string; details?: Record<string, unknown> }
    if (response.status === 401 && !options.quietUnauthorized) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { code: e.code ?? 'UNAUTHENTICATED' } }))
    }
    throw new ApiError(
      e.code ?? `HTTP_${response.status}`,
      e.message ?? `The server answered with an error (HTTP ${response.status}).`,
      e.hint ?? 'Try again in a moment.',
      response.status,
      e.details ?? {},
    )
  }
  return data as T
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Downloads a file from the server (backup, export); the name comes from the answer (Content-Disposition). */
export async function downloadFile(path: string, timeoutMs = 60000): Promise<{ blob: Blob; name: string }> {
  let response: Response
  try {
    response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new ApiError(
      'NETWORK',
      navigator.onLine ? 'The server cannot be reached.' : 'This device has no internet connection.',
      'Check the connection and try again.',
      0,
    )
  }
  if (!response.ok) {
    const e = (safeJson(await response.text()) ?? {}) as { code?: string; message?: string; hint?: string }
    if (response.status === 401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { code: e.code } }))
    throw new ApiError(
      e.code ?? `HTTP_${response.status}`,
      e.message ?? `The server answered with an error (HTTP ${response.status}).`,
      e.hint ?? 'Try again in a moment.',
      response.status,
    )
  }
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'plms-file'
  return { blob: await response.blob(), name }
}
