// `pnpm tunnel`: makes PLMS reachable from a phone over HTTPS.
// 1. builds the client and serves the production build on port 4173 (proxying /api to the server),
// 2. opens a Cloudflare quick tunnel (no account needed) to that port,
// 3. prints the temporary https://….trycloudflare.com address and a QR code.
// Requires `pnpm dev` to be running in another terminal (server + database).
import { spawn } from 'node:child_process'
import qrcode from 'qrcode-terminal'
import { ensureDocker, freePort, isWindows, root, run, runQuiet, shellCommand } from './lib.mjs'

ensureDocker()

try {
  const res = await fetch('http://localhost:8080/api/system/health', { signal: AbortSignal.timeout(3000) })
  if (!res.ok) throw new Error()
} catch {
  console.warn('\n⚠ The server does not answer on http://localhost:8080. Start "pnpm dev" in another terminal first.\n')
}

console.log('\n▶ Building the client…')
if ((await run('pnpm', ['--filter', 'plms-client', 'build'])) !== 0) process.exit(1)

console.log('\n▶ Serving the build on http://localhost:4173 …')
const [pc, pa, pshell] = shellCommand('pnpm', ['--filter', 'plms-client', 'preview', '--host', '0.0.0.0'])
const preview = spawn(pc, pa, { cwd: root, stdio: 'ignore', shell: pshell })

console.log('▶ Opening the Cloudflare tunnel…')
runQuiet('docker', ['compose', '--profile', 'tunnel', 'rm', '-sf', 'cloudflared'])
if (runQuiet('docker', ['compose', '--profile', 'tunnel', 'up', '-d', 'cloudflared']).status !== 0) {
  console.error('✖ The tunnel container could not be started.')
  stop(1)
}

let url = null
for (let i = 0; i < 60 && !url; i++) {
  await new Promise((r) => setTimeout(r, 1000))
  const logs = runQuiet('docker', ['compose', '--profile', 'tunnel', 'logs', 'cloudflared']).stdout
  url = logs.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null
}
if (!url) {
  console.error('✖ No tunnel address received from Cloudflare within 60 seconds. Check your internet connection.')
  stop(1)
}

console.log(`
──────────────────────────────────────────────────────────────
  Open this address on your phone (or scan the QR code):

    ${url}
`)
qrcode.generate(url, { small: true })
console.log(`
  The address changes every time the tunnel is started.
  It can take up to ~30 seconds until the address works.
  Stop with Ctrl+C.
──────────────────────────────────────────────────────────────
`)

function stop(code = 0) {
  console.log('\n▶ Closing the tunnel…')
  runQuiet('docker', ['compose', '--profile', 'tunnel', 'rm', '-sf', 'cloudflared'])
  if (isWindows && preview.pid) runQuiet('taskkill', ['/pid', String(preview.pid), '/T', '/F'])
  else preview.kill()
  freePort(4173)
  process.exit(code)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
