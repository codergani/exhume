import { autopsyReportSchema } from '../ai/schema'
import { CRYPT_KEY, parseCrypt, serializeCrypt, type CryptEntry } from '../lib/crypt'

/** Reads the crypt. Never throws and never logs; unreadable storage gives `available: false`. */
export function readCrypt(): { entries: CryptEntry[]; available: boolean } {
  try {
    const raw = window.localStorage.getItem(CRYPT_KEY)
    return { entries: parseCrypt(raw, autopsyReportSchema), available: true }
  } catch {
    return { entries: [], available: false }
  }
}

/** Writes the crypt. Returns false when the browser refuses; never throws. */
export function writeCrypt(entries: CryptEntry[]): boolean {
  try {
    window.localStorage.setItem(CRYPT_KEY, serializeCrypt(entries))
    return true
  } catch {
    return false
  }
}

let counter = 0

/** A fresh id matching ^[A-Za-z0-9-]{1,64}$. */
export function newEntryId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    // fall through to the counter id
  }
  counter += 1
  return `${Date.now().toString(36)}-${counter.toString(36)}`
}
