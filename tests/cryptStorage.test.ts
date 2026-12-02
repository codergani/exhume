// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CRYPT_KEY, type CryptEntry } from '../src/lib/crypt'
import { newEntryId, readCrypt, writeCrypt } from '../src/ui/cryptStorage'

const entry: CryptEntry = {
  id: 'entry-one',
  owner: 'lanternworks',
  repo: 'lantern',
  savedAt: '2025-06-15T12:00:00Z',
  note: 'worth a look',
  vitals: {
    lastPushDate: '2024-11-15T09:30:00Z',
    archived: false,
    openIssueCount: 4,
    starCount: 128,
    monthsSinceLastPush: 7,
  },
  forks: { status: 'skipped' },
  report: {
    causeOfDeath: 'Not dead. Last push 7 months ago.',
    severity: 'stable',
    steps: [
      { order: 1, action: 'Triage 4 issues', rationale: 'Four are open.' },
      { order: 2, action: 'Cut a release', rationale: 'Ends the gap.' },
      { order: 3, action: 'Set a review date', rationale: 'Before 12 months.' },
    ],
    generatedAt: '2025-06-15T12:00:05Z',
  },
}

const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')

function restore() {
  if (descriptor) Object.defineProperty(window, 'localStorage', descriptor)
}

describe('cryptStorage', () => {
  beforeEach(() => {
    restore()
    window.localStorage.clear()
  })
  afterEach(() => {
    restore()
    window.localStorage.clear()
  })

  it('reads back what it wrote', () => {
    expect(writeCrypt([entry])).toBe(true)
    expect(readCrypt()).toEqual({ entries: [entry], available: true })
  })

  it('treats a corrupt stored value as an empty, available crypt', () => {
    window.localStorage.setItem(CRYPT_KEY, '{not json')
    expect(readCrypt()).toEqual({ entries: [], available: true })
  })

  it('reports unavailable when the localStorage getter throws', () => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('denied')
      },
    })
    expect(readCrypt()).toEqual({ entries: [], available: false })
    expect(writeCrypt([entry])).toBe(false)
  })

  it('returns false when setItem throws a quota error', () => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
    try {
      expect(writeCrypt([entry])).toBe(false)
    } finally {
      Storage.prototype.setItem = original
    }
  })

  it('makes distinct ids that match the id pattern', () => {
    const a = newEntryId()
    const b = newEntryId()
    expect(a).toMatch(/^[A-Za-z0-9-]{1,64}$/)
    expect(b).toMatch(/^[A-Za-z0-9-]{1,64}$/)
    expect(a).not.toBe(b)
  })
})
