// The address of the PLMS server the desktop app opens. Order: environment variable PLMS_URL, the address saved in the
// settings of the app (desktop-settings.json in the user data folder), http://localhost:8080 (`pnpm start`).
const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_URL = 'http://localhost:8080'

function file(userData) {
  return path.join(userData, 'desktop-settings.json')
}

/** Only http(s) addresses; the trailing slash is removed. */
function cleanUrl(value) {
  try {
    const url = new URL(String(value).trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.origin
  } catch {
    return null
  }
}

function serverUrl(userData, env = process.env) {
  const fromEnv = env.PLMS_URL && cleanUrl(env.PLMS_URL)
  if (fromEnv) return fromEnv
  try {
    const saved = cleanUrl(JSON.parse(fs.readFileSync(file(userData), 'utf8')).serverUrl)
    if (saved) return saved
  } catch {
    // no settings yet
  }
  return DEFAULT_URL
}

function saveServerUrl(userData, value) {
  const url = cleanUrl(value)
  if (!url) return null
  fs.mkdirSync(userData, { recursive: true })
  fs.writeFileSync(file(userData), JSON.stringify({ serverUrl: url }, null, 2))
  return url
}

module.exports = { DEFAULT_URL, cleanUrl, serverUrl, saveServerUrl }
