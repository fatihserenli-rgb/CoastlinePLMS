// `pnpm start`: production mode on one address (step 16). Builds the client, starts PostgreSQL and Mailpit in Docker
// and the server, which serves the built client too: http://localhost:8080. The developer tools (developer clock in
// Settings) are on for trying the system; PLMS_DEV_TOOLS=false turns them off.
// The desktop app (`pnpm desktop`) opens this address.
import { join } from 'node:path'
import { ensureDocker, mavenWrapper, root, run } from './lib.mjs'

ensureDocker()
console.log('\n▶ Building the client…')
if ((await run('pnpm', ['--filter', 'plms-client', 'build'])) !== 0) {
  console.error('\n✖ The client could not be built. See the messages above.\n')
  process.exit(1)
}
console.log('\n▶ Starting PostgreSQL and Mailpit in Docker…')
if ((await run('docker', ['compose', 'up', '-d', '--wait', 'db', 'mailpit'])) !== 0) {
  console.error('\n✖ The Docker services could not be started. See the messages above.\n')
  process.exit(1)
}
console.log(`
──────────────────────────────────────────────────────────────
  PLMS (production mode) is starting
    App and server . http://localhost:8080
    Mail (Mailpit) . http://localhost:8025
  Stop with Ctrl+C.
──────────────────────────────────────────────────────────────
`)
const code = await run(mavenWrapper, ['-q', '-f', join(root, 'server', 'pom.xml'), 'spring-boot:run'], {
  env: {
    ...process.env,
    PLMS_CLIENT_DIR: join(root, 'client', 'dist'),
    PLMS_PUBLIC_URL: process.env.PLMS_PUBLIC_URL ?? 'http://localhost:8080',
    PLMS_DEV_TOOLS: process.env.PLMS_DEV_TOOLS ?? 'true',
  },
})
process.exit(code)
