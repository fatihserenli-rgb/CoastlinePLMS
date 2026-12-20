/**
 * Rules for patrons on the device – the mirror of the server rules (server: domain/patron/PatronRules.java).
 */
import type { FieldErrors } from '../catalog/rules'
import type { Patron, PatronData } from './types'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE = /^[0-9 +()./-]+$/

/** FR-4, UC-2 step 3: a name and at least one contact detail, both valid. */
export function validatePatron(d: PatronData, others: Patron[] = [], ownId?: string): FieldErrors {
  const e: FieldErrors = {}
  const email = d.email?.trim() || null
  const phone = d.phone?.trim() || null
  if (!d.name.trim()) e.name = 'The name is missing.'
  if (!email && !phone) {
    e.email = 'Enter an e-mail address or a phone number (at least one).'
    e.phone = e.email
  }
  if (email && !EMAIL.test(email)) e.email = `"${email}" is not a valid e-mail address.`
  if (phone) {
    const digits = phone.replace(/\D/g, '').length
    if (!PHONE.test(phone) || digits < 7 || digits > 15) e.phone = `"${phone}" is not a valid phone number.`
  }
  if (email && !e.email) {
    const other = others.find((p) => p.id !== ownId && p.email === email.toLowerCase())
    if (other) e.email = `Another patron (${other.name}) already uses the e-mail address ${email.toLowerCase()}.`
  }
  return e
}

/** Cleans the data like the server does. */
export function cleanPatron(d: PatronData): PatronData {
  const email = d.email?.trim() || null
  return { name: d.name.trim(), email: email ? email.toLowerCase() : null, phone: d.phone?.trim() || null }
}

/** What prevents a deactivation (FR-7). Loans come with step 7 and fines with step 8; until then nothing does. */
export interface OpenObligations {
  loans: string[]
  fines: string[]
}

/** NFR-26: what remains of a patron whose personal data was deleted (the same as the server). */
export const ERASED = { name: 'Deleted patron', email: null, phone: null }

export const isErased = (p: { name: string; email: string | null; phone: string | null }) =>
  p.name === ERASED.name && p.email === null && p.phone === null

/** NFR-26: personal data is needed while the patron has loans or fines (the same text as the server). */
export function erasureRefusal(name: string, open: OpenObligations): string | null {
  const parts = [
    open.loans.length ? `${open.loans.length} active loan${open.loans.length === 1 ? '' : 's'}` : null,
    open.fines.length ? `${open.fines.length} unpaid fine${open.fines.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean)
  return parts.length ? `The personal data of ${name} cannot be deleted yet: ${parts.join(' and ')}.` : null
}

export function deactivationRefusal(name: string, open: OpenObligations): string | null {
  const parts = [
    open.loans.length ? `${open.loans.length} active loan${open.loans.length === 1 ? '' : 's'}` : null,
    open.fines.length ? `${open.fines.length} unpaid fine${open.fines.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean)
  return parts.length ? `${name} cannot be deactivated: ${parts.join(' and ')}.` : null
}
