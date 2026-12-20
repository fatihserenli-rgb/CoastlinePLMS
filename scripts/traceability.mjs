// `pnpm traceability`: requirement → test traceability (step 16). The tests name the requirements they check (FR-x,
// NFR-x, UC-x and the scenarios of the RAD) in their names, their describe blocks or a comment on the line of the
// test. This script collects them and writes docs/TRACEABILITY.md.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { root } from './lib.mjs'

const COUNTS = { FR: 82, NFR: 33, UC: 24 }
const SCENARIOS = [
  'addDuneWithOnlineMetadata',
  'addSecondCopy',
  'lendDune',
  'reserveHotRead',
  'lateReturnWithFine',
  'trackReadingProgress',
  'createSciFiList',
  'registerAndInstall',
  'logReadingOnTheTrain',
]
/** Requirements that are met by the design or the technology and checked by review rather than a test. */
const BY_DESIGN = {
  'NFR-4': 'English user interface – every screen test reads English texts',
  'NFR-12': 'Business rules in the domain classes and src/*/xxxRules.ts, tested by unit tests (rules/*.json)',
  'NFR-13': 'Lending, reservations and fines refer to MediaItem/Copy, not to Book or DVD',
  'NFR-14': 'Technology: React + TypeScript PWA (client/)',
  'NFR-15': 'Technology: Java, Spring Boot, JDBC, PostgreSQL (server/)',
  'NFR-16': 'Observer pattern: NotificationCenter and NotificationObserver (step 9)',
  'NFR-18': 'Technology choice documented in the README',
  'NFR-23': 'E-mail over SMTP (Mailpit in development) – account e-mails are tested',
  'NFR-25': 'Only a browser is needed; a new account starts with an empty library',
  'NFR-27': 'Passwords stored as BCrypt hashes (CoreConfig.passwordEncoder)',
  'NFR-28': 'The source of online details is shown and linked (FR-26)',
  'NFR-29': 'pnpm licenses (docs/LICENSES.md)',
  'NFR-31': 'One client code base for browser, phone and the Electron app',
  'NFR-32': 'REST + JSON; HTTPS in production (HSTS header, step 16)',
  'NFR-33': 'Separation tested (SelfServiceFlowTest); encryption at rest is a setting of the cloud database (README)',
}

function files(dir, test) {
  const out = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...files(p, test))
    else if (test(name)) out.push(p)
  }
  return out
}

/** "FR-55 – FR-58", "FR-59 – FR-63", "FR-15" … → ['FR-55', 'FR-56', …] */
function ids(text) {
  const found = new Set()
  const range = /\b(FR|NFR|UC)-(\d+)\s*[–-]\s*(?:(?:FR|NFR|UC)-)?(\d+)\b/g
  for (const m of text.matchAll(range)) {
    const [from, to] = [Number(m[2]), Number(m[3])]
    if (to > from && to - from < 20) for (let i = from; i <= to; i++) found.add(`${m[1]}-${i}`)
  }
  for (const m of text.matchAll(/\b(FR|NFR|UC)-(\d+)\b/g)) found.add(`${m[1]}-${m[2]}`)
  return [...found].filter((id) => Number(id.split('-')[1]) <= COUNTS[id.split('-')[0]])
}

const sources = [
  { layer: 'server', files: files(join(root, 'server', 'src', 'test'), (n) => n.endsWith('.java')) },
  { layer: 'client', files: files(join(root, 'client', 'src'), (n) => /\.test\.tsx?$/.test(n)) },
  { layer: 'e2e', files: files(join(root, 'client', 'e2e'), (n) => n.endsWith('.spec.ts')) },
]

const byId = new Map()
const byScenario = new Map(SCENARIOS.map((s) => [s, []]))
let testCount = 0
const add = (id, ref) => {
  if (!byId.has(id)) byId.set(id, [])
  if (!byId.get(id).includes(ref)) byId.get(id).push(ref)
}

for (const { layer, files: list } of sources) {
  for (const file of list) {
    const rel = relative(root, file).replaceAll('\\', '/')
    const text = readFileSync(file, 'utf8')
    const lines = text.split(/\r?\n/)
    // the context of a file: its header comment / class comment / describe titles
    let context = []
    lines.forEach((line, i) => {
      const isTest =
        layer === 'server'
          ? /\bvoid\s+\w+\(/.test(line) &&
            lines.slice(Math.max(0, i - 3), i).some((l) => /^\s*@(?:Test|TestFactory|ParameterizedTest)\b/.test(l))
          : /^\s*(?:it|test)\(\s*(?:['"`]|[\w.]+\s*,)/.test(line)
      const describe = /^\s*(?:test\.)?describe\(\s*['"`]/.test(line)
      if (describe) context = ids(line)
      if (!isTest) return
      testCount++
      const name =
        layer === 'server'
          ? line.match(/void\s+(\w+)\(/)[1]
          : (line.match(/\(\s*(['"`])(.*?)\1/) ?? [null, null, '(one test per shared rule vector)'])[2]
      const ref = `\`${rel}\` – ${name}`
      const own = ids(line)
      for (const id of own.length ? own : context) add(id, ref)
      for (const s of SCENARIOS) if (line.includes(s)) byScenario.get(s).push(ref)
    })
    // requirements named only in the header of the file count for the file
    const header = lines.slice(0, 40).join('\n')
    for (const id of ids(header)) if (!byId.has(id)) add(id, `\`${rel}\` (whole file)`)
    for (const s of SCENARIOS) if (header.includes(s) && byScenario.get(s).length === 0) byScenario.get(s).push(`\`${rel}\` (whole file)`)
  }
}

const all = Object.entries(COUNTS).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => `${k}-${i + 1}`))
const covered = all.filter((id) => byId.has(id))
const section = (kind, title) => {
  const rows = all
    .filter((id) => id.startsWith(kind + '-'))
    .map((id) => {
      const refs = byId.get(id) ?? []
      const shown = refs.slice(0, 6).join('<br>') + (refs.length > 6 ? `<br>… and ${refs.length - 6} more` : '')
      return `| ${id} | ${refs.length || (BY_DESIGN[id] ? '–' : '**0**')} | ${shown || BY_DESIGN[id] || '**not covered**'} |`
    })
  return `## ${title}\n\n| Requirement | Tests | Tests (first ones) or how it is checked |\n|---|---|---|\n${rows.join('\n')}\n`
}

const missing = all.filter((id) => !byId.has(id) && !BY_DESIGN[id])
const md = `# Traceability: requirements → tests

Generated by \`pnpm traceability\` on ${new Date().toISOString().slice(0, 10)} from the names and comments of the
${testCount} test declarations of the automatic tests (server: JUnit, client: Vitest, end-to-end: Playwright; a test that
runs once per shared rule vector counts once). Requirement numbers as in the RAD
(issue 1.1). A test counts for a requirement when the requirement is named in the test's name, in a comment on its
line, or in its describe block; a file header counts when no single test names the requirement.

| | Requirements | With tests | Checked by design or review |
|---|---|---|---|
| Functional (FR) | ${COUNTS.FR} | ${covered.filter((i) => i.startsWith('FR-')).length} | – |
| Nonfunctional (NFR) | ${COUNTS.NFR} | ${covered.filter((i) => i.startsWith('NFR-')).length} | ${Object.keys(BY_DESIGN).filter((i) => !byId.has(i)).length} |
| Use cases (UC) | ${COUNTS.UC} | ${covered.filter((i) => i.startsWith('UC-')).length} | – |

${missing.length ? `**Without a test:** ${missing.join(', ')}` : '**Every requirement and use case is covered by at least one test or checked by design.**'}

## Scenarios of the RAD

| Scenario | Tests |
|---|---|
${SCENARIOS.map((s) => `| ${s} | ${byScenario.get(s).join('<br>') || '**not covered**'} |`).join('\n')}

${section('FR', 'Functional requirements')}
${section('NFR', 'Nonfunctional requirements')}
${section('UC', 'Use cases')}`

writeFileSync(join(root, 'docs', 'TRACEABILITY.md'), md)
console.log(`docs/TRACEABILITY.md written: ${testCount} tests, ${covered.length} of ${all.length} requirements with tests.`)
if (missing.length) console.log(`without a test: ${missing.join(', ')}`)
const noScenario = SCENARIOS.filter((s) => byScenario.get(s).length === 0)
if (noScenario.length) console.log(`scenarios without a test: ${noScenario.join(', ')}`)
