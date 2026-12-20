/** Response of GET /api/system/health (server: SystemController). */
export interface HealthResponse {
  status: 'UP' | 'DEGRADED'
  version: string
  serverTime: string
  database: { status: 'UP' | 'DOWN'; version: string | null; schemaVersion: string | null }
}

export type SystemStatus =
  | { kind: 'up'; health: HealthResponse }
  | { kind: 'degraded'; health: HealthResponse } // server reachable, database not
  | { kind: 'unreachable'; reason: string } // no answer from the server

/** Asks the server for its status; gives up after the timeout. */
export async function fetchSystemStatus(timeoutMs = 5000): Promise<SystemStatus> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch('/api/system/health', { signal: controller.signal, cache: 'no-store' })
    const body = (await res.json().catch(() => null)) as HealthResponse | null
    if (body && body.status === 'UP') return { kind: 'up', health: body }
    if (body && body.status === 'DEGRADED') return { kind: 'degraded', health: body }
    return { kind: 'unreachable', reason: `Unexpected answer (HTTP ${res.status})` }
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === 'AbortError'
    return { kind: 'unreachable', reason: aborted ? 'No answer within 5 seconds' : 'Server cannot be reached' }
  } finally {
    clearTimeout(timer)
  }
}
