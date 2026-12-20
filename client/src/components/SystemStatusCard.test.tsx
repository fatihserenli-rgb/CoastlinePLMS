import { MantineProvider } from '@mantine/core'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { theme } from '../theme'
import { SystemStatusCard } from './SystemStatusCard'

function renderCard() {
  render(
    <MantineProvider theme={theme}>
      <SystemStatusCard />
    </MantineProvider>,
  )
}

function respond(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })))
}

const health = (dbUp: boolean) => ({
  status: dbUp ? 'UP' : 'DEGRADED',
  version: '0.1.0',
  serverTime: '2026-11-10T12:00:00Z',
  database: dbUp ? { status: 'UP', version: '16.4', schemaVersion: '1' } : { status: 'DOWN', version: null, schemaVersion: null },
})

afterEach(() => vi.unstubAllGlobals())

describe('SystemStatusCard', () => {
  it('reports server and database as running', async () => {
    respond(200, health(true))
    renderCard()
    expect(await screen.findByText('Server running')).toBeInTheDocument()
    expect(screen.getByText('Database connected')).toBeInTheDocument()
    expect(screen.getByText(/schema version 1/)).toBeInTheDocument()
  })

  it('reports a database problem with a next step (NFR-2)', async () => {
    respond(503, health(false))
    renderCard()
    expect(await screen.findByText('Database unreachable')).toBeInTheDocument()
    expect(screen.getByText(/docker compose ps/)).toBeInTheDocument()
  })

  it('reports an unreachable server with a next step (NFR-2)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    renderCard()
    expect(await screen.findByText('Server unreachable')).toBeInTheDocument()
    expect(screen.getByText(/pnpm dev/)).toBeInTheDocument()
  })
})
