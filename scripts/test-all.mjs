// `pnpm test`: runs the server tests (JUnit + Testcontainers) and the client tests (Vitest).
import { join } from 'node:path'
import { ensureDocker, mavenWrapper, root, run } from './lib.mjs'

ensureDocker() // the server tests start a PostgreSQL container
console.log('\n▶ Server tests (JUnit, real PostgreSQL in a test container)…\n')
const server = await run(mavenWrapper, ['-B', 'test'], { cwd: join(root, 'server') })
console.log('\n▶ Client tests (Vitest)…\n')
const client = await run('pnpm', ['--filter', 'plms-client', 'test'])

console.log('\n──────────── Summary ────────────')
console.log(`  Server tests: ${server === 0 ? '✔ passed' : '✖ FAILED'}`)
console.log(`  Client tests: ${client === 0 ? '✔ passed' : '✖ FAILED'}`)
console.log('─────────────────────────────────\n')
process.exit(server === 0 && client === 0 ? 0 : 1)
