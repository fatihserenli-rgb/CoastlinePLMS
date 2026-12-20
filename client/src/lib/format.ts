// Date and amount formats of NFR-4: dates as DD.MM.YYYY, amounts in Turkish lira (TL).

const pad = (n: number) => String(n).padStart(2, '0')

/** 10.11.2026 */
export function formatDate(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
}

/** 10.11.2026 13:49 */
export function formatDateTime(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 6,00 TL */
export function formatAmount(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')} TL`
}
