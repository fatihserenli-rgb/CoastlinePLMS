// Small helpers shared by the development scripts (cross-platform: Windows, macOS, Linux).
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = join(dirname(fileURLToPath(import.meta.url)), '..')
export const isWindows = process.platform === 'win32'

const quote = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)

/**
 * Builds the spawn arguments. On Windows, .cmd files (pnpm, mvnw) can only be started through the
 * shell, so the command is passed as one quoted command line.
 */
export function shellCommand(cmd, args) {
  return isWindows ? [[cmd, ...args].map(quote).join(' '), [], true] : [cmd, args, false]
}

/** Runs a command, streams its output and resolves with the exit code. */
export function run(cmd, args, opts = {}) {
  const [c, a, shell] = shellCommand(cmd, args)
  return new Promise((resolve) => {
    const child = spawn(c, a, { cwd: root, stdio: 'inherit', shell, ...opts })
    child.on('exit', (code) => resolve(code ?? 1))
  })
}

/** Runs a command synchronously and returns { status, stdout }. */
export function runQuiet(cmd, args, opts = {}) {
  const [c, a, shell] = shellCommand(cmd, args)
  const r = spawnSync(c, a, { cwd: root, encoding: 'utf8', shell, ...opts })
  return { status: r.status ?? 1, stdout: (r.stdout ?? '') + (r.stderr ?? '') }
}

export function ensureDocker() {
  if (runQuiet('docker', ['info']).status !== 0) {
    console.error('\n✖ Docker is not running. Start Docker Desktop, wait until it shows "Engine running", then try again.\n')
    process.exit(1)
  }
}

export const mavenWrapper = join(root, 'server', isWindows ? 'mvnw.cmd' : 'mvnw')

/** Stops a process that still listens on the given port (e.g. a preview server left over from a previous run). */
export function freePort(port) {
  if (isWindows) {
    const out = runQuiet('netstat', ['-ano', '-p', 'TCP']).stdout
    const pids = new Set(
      out
        .split(/\r?\n/)
        .filter((l) => l.includes(`:${port} `) && l.includes('LISTENING'))
        .map((l) => l.trim().split(/\s+/).pop()),
    )
    for (const pid of pids) if (pid && pid !== '0') runQuiet('taskkill', ['/pid', pid, '/T', '/F'])
  } else {
    runQuiet('sh', ['-c', `lsof -ti tcp:${port} | xargs -r kill`])
  }
}
