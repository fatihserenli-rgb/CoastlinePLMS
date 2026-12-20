// `pnpm dev`: starts PostgreSQL and Mailpit in Docker, then the Java server and the React client.
import concurrently from 'concurrently'
import { ensureDocker, root, run } from './lib.mjs'

ensureDocker()
console.log('\n▶ Starting PostgreSQL and Mailpit in Docker…')
if ((await run('docker', ['compose', 'up', '-d', '--wait', 'db', 'mailpit'])) !== 0) {
  console.error('\n✖ The Docker services could not be started. See the messages above.\n')
  process.exit(1)
}

console.log(`
──────────────────────────────────────────────────────────────
  PLMS is starting (the first start of the server can take a minute)
    App ............ http://localhost:5173
    Mail (Mailpit) . http://localhost:8025
    Server health .. http://localhost:8080/api/system/health
  Stop with Ctrl+C.
──────────────────────────────────────────────────────────────
`)

const { result } = concurrently(
  [
    {
      name: 'server',
      command: 'node scripts/run-maven.mjs -q spring-boot:run',
      prefixColor: 'blue',
      // developer tools (step 7): the developer clock in Settings; never set for real use
      env: { PLMS_DEV_TOOLS: 'true' },
    },
    { name: 'client', command: 'pnpm --filter plms-client dev', prefixColor: 'green' },
  ],
  { cwd: root, killOthersOn: ['failure'], prefix: 'name' },
)
result.then(
  () => process.exit(0),
  () => process.exit(1),
)
