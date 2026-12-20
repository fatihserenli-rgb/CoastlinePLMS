/**
 * The time of the library on this device. Normally the real time; the developer clock (Settings → Developer tools,
 * step 7) moves it by an offset that the server sends with the synchronisation, so that the device computes "today"
 * (loan dates, due dates, overdue loans) like the server – also offline.
 */

let offsetMs = 0

/** Offset of the developer clock in seconds (0 = real time). */
export function setClockOffset(seconds: number) {
  offsetMs = Number.isFinite(seconds) ? seconds * 1000 : 0
}

export function clockOffsetSeconds(): number {
  return offsetMs / 1000
}

/** The current time of the library. */
export function now(): Date {
  return new Date(Date.now() + offsetMs)
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Today as YYYY-MM-DD in the time zone of the device. */
export function localToday(): string {
  return todayWithOffset(offsetMs / 1000)
}

/** Today as YYYY-MM-DD with the given offset of the developer clock. */
export function todayWithOffset(seconds: number): string {
  const d = new Date(Date.now() + seconds * 1000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
