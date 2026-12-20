// `pnpm demo`: creates the demo account of the RAD scenarios with a small library.
//   pnpm demo                      -> account ayse@example.com / secret-123 with 10 books and DVDs
//   pnpm demo -- --bulk 5000       -> additionally 5000 generated books with 2 copies each (10,000 copies, NFR-8)
// Needs `pnpm dev` (server on :8080, Mailpit on :8025). `docker compose up` runs it once in the `demo` container;
// there the addresses come from PLMS_SERVER, PLMS_MAILPIT and PLMS_APP_URL.
import { randomUUID } from 'node:crypto'

const SERVER = process.env.PLMS_SERVER ?? 'http://localhost:8080'
const MAILPIT = process.env.PLMS_MAILPIT ?? 'http://localhost:8025'
const APP_URL = process.env.PLMS_APP_URL ?? 'http://localhost:5173'
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const EMAIL = option('email', 'ayse@example.com')
const PASSWORD = option('password', 'secret-123')
const BULK = Number(option('bulk', '0'))

let cookie = ''
async function call(method, path, body) {
  const res = await fetch(SERVER + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-PLMS-Client': 'demo', Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const set = res.headers.get('set-cookie')
  if (set?.startsWith('plms_session=')) cookie = set.split(';')[0]
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

async function verificationToken() {
  for (let i = 0; i < 20; i++) {
    const search = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${EMAIL}"`)}`)).json()
    for (const m of search.messages ?? []) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()
      const token = msg.Text.match(/verify-email\?token=([A-Za-z0-9_-]+)/)?.[1]
      if (token) return token
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('The confirmation e-mail did not arrive in Mailpit.')
}

async function logIn() {
  try {
    await fetch(`${SERVER}/api/system/health`)
  } catch {
    console.error('\n✖ The server does not answer. Start "pnpm dev" first.\n')
    process.exit(1)
  }
  const reg = await call('POST', '/api/auth/register', { name: 'Ayşe Yılmaz', email: EMAIL, password: PASSWORD })
  if (reg.status === 201) {
    const v = await call('POST', '/api/auth/verify-email', { token: await verificationToken(), deviceName: 'Demo script', platform: 'Script' })
    if (v.status !== 200) throw new Error(`Confirmation failed: ${JSON.stringify(v.body)}`)
    console.log(`✔ Account ${EMAIL} created (password: ${PASSWORD})`)
    return
  }
  const login = await call('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD, deviceName: 'Demo script', platform: 'Script' })
  if (login.status !== 200) {
    console.error(`\n✖ ${EMAIL} exists, but the login failed: ${login.body?.message ?? login.status}\n`)
    process.exit(1)
  }
  console.log(`✔ Logged in as ${EMAIL}`)
}

const book = (title, authors, isbn, publisher, year, pageCount, genre, tags, shelves, lowStockThreshold = 0) => ({
  item: { kind: 'BOOK', title, authors, isbn, publisher, year, pageCount, genre, language: 'English', tags, lowStockThreshold },
  shelves,
})
const dvd = (title, director, studio, year, runtimeMinutes, discFormat, genre, shelves) => ({
  item: { kind: 'DVD', title, director, studio, year, runtimeMinutes, discFormat, genre, language: 'English', tags: [] },
  shelves,
})

// The items of the RAD scenarios and mock-ups (Section 3.4.1, Figures 3.16 – 3.19)
const LIBRARY = [
  book('Dune', ['Frank Herbert'], '9780441013593', 'Ace', 2005, 896, 'Science fiction', ['sci-fi', 'classic'], [['A3', 'GOOD'], ['A3', 'WORN']], 1),
  book('The Name of the Wind', ['Patrick Rothfuss'], '9780756404741', 'DAW', 2008, 662, 'Fantasy', ['fantasy'], [['A1', 'GOOD']]),
  book('Neuromancer', ['William Gibson'], '9780441569595', 'Ace', 1984, 271, 'Science fiction', ['sci-fi', 'cyberpunk'], [['A3', 'WORN']]),
  book('Sapiens', ['Yuval Noah Harari'], '9780062316097', 'Harper', 2015, 443, 'History', ['non-fiction'], [['B2', 'NEW']]),
  book('1984', ['George Orwell'], '9780451524935', 'Signet', 1961, 328, 'Dystopia', ['classic'], [['A2', 'WORN']]),
  book('Clean Code', ['Robert C. Martin'], '9780132350884', 'Prentice Hall', 2008, 464, 'Software', ['programming'], [['C1', 'GOOD']]),
  book('The Hobbit', ['J. R. R. Tolkien'], '9780547928227', 'Mariner', 2012, 300, 'Fantasy', ['fantasy', 'classic'], [['A1', 'GOOD'], ['A1', 'GOOD']], 1),
  dvd('Interstellar', 'Christopher Nolan', 'Paramount', 2014, 169, 'Blu-ray', 'Science fiction', [['D1', 'GOOD']]),
  dvd('Blade Runner 2049', 'Denis Villeneuve', 'Warner Bros.', 2017, 164, 'Blu-ray', 'Science fiction', [['D1', 'NEW']]),
  dvd('Breaking Bad – Season 1', 'Vince Gilligan', 'Sony Pictures', 2008, 336, 'DVD', 'Drama', [['D2', 'GOOD']]),
]

function commandsFor({ item, shelves }) {
  const id = randomUUID()
  const at = new Date().toISOString()
  const [first, ...more] = shelves
  return [
    { id: randomUUID(), type: 'AddMediaItem', createdAt: at, payload: { id, item, firstCopy: { id: randomUUID(), shelfLocation: first[0], condition: first[1] } } },
    ...more.map(([shelfLocation, condition]) => ({
      id: randomUUID(),
      type: 'AddCopy',
      createdAt: at,
      payload: { id: randomUUID(), mediaItemId: id, shelfLocation, condition },
    })),
  ]
}

async function push(commands, label) {
  let rejected = 0
  for (let i = 0; i < commands.length; i += 500) {
    const r = await call('POST', '/api/sync/push', { commands: commands.slice(i, i + 500) })
    rejected += r.body.results.filter((x) => x.status !== 'APPLIED').length
    if (commands.length > 500) process.stdout.write(`\r  ${label}: ${Math.min(i + 500, commands.length)} / ${commands.length} changes`)
  }
  if (commands.length > 500) process.stdout.write('\n')
  if (rejected) console.warn(`⚠ ${rejected} changes were refused by the server`)
}

await logIn()
const existing = await call('GET', '/api/sync/pull?since=0&limit=1000')
const titles = new Set(existing.body.changes.filter((c) => c.type === 'mediaItem' && !c.deleted).map((c) => c.data.title))
const missing = LIBRARY.filter((e) => !titles.has(e.item.title))
if (missing.length) {
  await push(missing.flatMap(commandsFor), 'demo library')
  console.log(`✔ ${missing.length} items of the RAD scenarios added`)
} else {
  console.log('✔ The demo items are already there')
}

// The patrons of the RAD scenarios (Section 3.4.1: Mehmet, Zeynep, Elif) and one more (step 6)
const PATRONS = [
  { name: 'Mehmet Kaya', email: 'mehmet.kaya@example.com', phone: '0532 111 22 33' },
  { name: 'Zeynep Ak', email: 'zeynep.ak@example.com', phone: null },
  { name: 'Elif Şahin', email: null, phone: '0533 444 55 66' },
  { name: 'Can Demir', email: 'can.demir@example.com', phone: '0534 777 88 99' },
]
const names = new Set(existing.body.changes.filter((c) => c.type === 'patron').map((c) => c.data.name))
const newPatrons = PATRONS.filter((p) => !names.has(p.name))
if (newPatrons.length) {
  const at = new Date().toISOString()
  await push(
    newPatrons.map((p) => ({ id: randomUUID(), type: 'AddPatron', createdAt: at, payload: { id: randomUUID(), ...p } })),
    'patrons',
  )
  console.log(`✔ ${newPatrons.length} patrons of the RAD scenarios added`)
} else {
  console.log('✔ The demo patrons are already there')
}

if (BULK > 0) {
  const genres = ['Science fiction', 'Fantasy', 'History', 'Crime', 'Biography', 'Poetry', 'Software', 'Travel']
  const generated = []
  for (let n = 1; n <= BULK; n++) {
    const no = String(n).padStart(5, '0')
    generated.push(
      book(`Generated book ${no}`, [`Author ${n % 400}`], null, 'Demo Press', 1950 + (n % 75), 100 + (n % 700),
        genres[n % genres.length], [`batch-${n % 20}`], [[`G${n % 50}`, 'GOOD'], [`G${n % 50}`, 'WORN']]),
    )
  }
  console.log(`▶ Adding ${BULK} generated books with 2 copies each…`)
  await push(generated.flatMap(commandsFor), 'generated books')
  console.log(`✔ ${BULK} books and ${BULK * 2} copies added`)
}
console.log(`\nLog in at ${APP_URL} with ${EMAIL} / ${PASSWORD}\n`)
