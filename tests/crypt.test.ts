import { describe, expect, it } from 'vitest'
import { autopsyReportSchema } from '../src/ai/schema'
import {
  CRYPT_KEY,
  MAX_ENTRIES,
  NOTE_MAX,
  addEntry,
  buildCryptExport,
  parseCrypt,
  removeEntry,
  serializeCrypt,
  updateNote,
} from '../src/lib/crypt'
import type { CryptEntry } from '../src/lib/crypt'

// Fixtures are deliberately loose so each case can break one field.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Mut = Record<string, any>

function makeEntry(id = 'entry-one', savedAt = '2025-06-15T12:00:00Z'): Mut {
  return {
    id,
    owner: 'lanternworks',
    repo: 'lantern',
    savedAt,
    note: 'worth a look',
    vitals: {
      lastPushDate: '2024-11-15T09:30:00Z',
      archived: false,
      openIssueCount: 4,
      starCount: 128,
      monthsSinceLastPush: 7,
    },
    forks: {
      status: 'available',
      living: [
        {
          owner: 'someone',
          name: 'lantern',
          htmlUrl: 'https://github.com/someone/lantern',
          starCount: 3,
          lastPushDate: '2025-05-01T00:00:00Z',
          archived: false,
        },
      ],
      inspected: 5,
      livingTotal: 1,
    },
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
}

const stored = (entries: unknown[], version: unknown = 1) =>
  JSON.stringify({ version, entries })
const parse = (raw: string | null) => parseCrypt(raw, autopsyReportSchema)
const typed = (e: Mut) => e as unknown as CryptEntry

function parseOne(fn: (e: Mut) => void): CryptEntry[] {
  const e = makeEntry()
  fn(e)
  return parse(stored([e]))
}

describe('constants', () => {
  it('match the design', () => {
    expect(CRYPT_KEY).toBe('exhume.crypt.v1')
    expect(MAX_ENTRIES).toBe(20)
    expect(NOTE_MAX).toBe(300)
  })
})

describe('parseCrypt', () => {
  it('accepts a valid entry unchanged', () => {
    expect(parse(stored([makeEntry()]))).toEqual([makeEntry()])
  })

  it('accepts skipped forks', () => {
    const out = parseOne((e) => {
      e.forks = { status: 'skipped' }
    })
    expect(out).toHaveLength(1)
    expect(out[0].forks).toEqual({ status: 'skipped' })
  })

  it('returns [] for null, empty string, invalid JSON, an array, a wrong version, missing entries', () => {
    expect(parse(null)).toEqual([])
    expect(parse('')).toEqual([])
    expect(parse('{not json')).toEqual([])
    expect(parse('[]')).toEqual([])
    expect(parse(stored([makeEntry()], 2))).toEqual([])
    expect(parse(JSON.stringify({ version: 1 }))).toEqual([])
  })

  it('keeps only valid entries from a mixed list', () => {
    const bad = makeEntry('bad-one')
    bad.owner = 'no/slash'
    const out = parse(stored([makeEntry('good-one'), bad, 42, null, makeEntry('good-two')]))
    expect(out.map((e) => e.id).sort()).toEqual(['good-one', 'good-two'])
  })

  it('keeps the first of duplicate ids', () => {
    const a = makeEntry('same-id')
    a.note = 'first'
    const b = makeEntry('same-id')
    b.note = 'second'
    const out = parse(stored([a, b]))
    expect(out).toHaveLength(1)
    expect(out[0].note).toBe('first')
  })

  it('rejects an invalid id', () => {
    expect(parseOne((e) => (e.id = 'has space'))).toEqual([])
  })

  it('rejects fork URLs that are not https://github.com/', () => {
    for (const url of ['javascript:alert(1)', 'http://github.com/a/b']) {
      expect(
        parseOne((e) => {
          e.forks.living[0].htmlUrl = url
        }),
      ).toEqual([])
    }
  })

  it('rejects more than 3 living forks and inconsistent counts', () => {
    expect(
      parseOne((e) => {
        e.forks.living = Array.from({ length: 4 }, () => ({ ...e.forks.living[0] }))
        e.forks.livingTotal = 4
        e.forks.inspected = 4
      }),
    ).toEqual([])
    expect(
      parseOne((e) => {
        e.forks.livingTotal = 0
      }),
    ).toEqual([])
  })

  it('rejects forks stored as unavailable', () => {
    expect(
      parseOne((e) => {
        e.forks = { status: 'unavailable', message: 'rate limited' }
      }),
    ).toEqual([])
  })

  it('rejects bad vitals', () => {
    expect(parseOne((e) => (e.vitals.starCount = -1))).toEqual([])
    expect(parseOne((e) => (e.vitals.archived = 'no'))).toEqual([])
    expect(parseOne((e) => (e.vitals.lastPushDate = 'yesterday'))).toEqual([])
  })

  it('rejects a note over 300 characters but accepts exactly 300', () => {
    expect(parseOne((e) => (e.note = 'a'.repeat(301)))).toEqual([])
    expect(parseOne((e) => (e.note = 'a'.repeat(300)))).toHaveLength(1)
  })

  it('rejects a note with a control character and accepts a newline', () => {
    expect(parseOne((e) => (e.note = 'bad\u0007note'))).toEqual([])
    expect(parseOne((e) => (e.note = 'two\nlines'))).toHaveLength(1)
  })

  it('rejects a report with 2 steps', () => {
    expect(
      parseOne((e) => {
        e.report.steps = e.report.steps.slice(0, 2)
      }),
    ).toEqual([])
  })

  it('rejects a bad generatedAt', () => {
    expect(parseOne((e) => (e.report.generatedAt = 'June 2025'))).toEqual([])
    expect(parseOne((e) => (e.report.generatedAt = '2025-13-45T99:00:00Z'))).toEqual([])
    expect(parseOne((e) => delete e.report.generatedAt)).toEqual([])
  })

  it('rejects a bad savedAt', () => {
    expect(parseOne((e) => (e.savedAt = '2025-06-15'))).toEqual([])
    expect(parseOne((e) => (e.savedAt = 12345))).toEqual([])
  })

  it('never throws on deep junk', () => {
    const junk: unknown[] = [
      { version: 1, entries: [{ vitals: null, forks: [], report: 'x' }] },
      { version: 1, entries: 'nope' },
      { version: 1, entries: [{ ...makeEntry(), forks: { status: 'available', living: [null] } }] },
      { version: 1, entries: [{ ...makeEntry(), report: { steps: [[[[]]]] } }] },
      'text',
      7,
      null,
    ]
    for (const j of junk) {
      expect(() => parse(JSON.stringify(j))).not.toThrow()
      expect(parse(JSON.stringify(j))).toEqual([])
    }
    expect(() => parseCrypt(undefined as unknown as string, autopsyReportSchema)).not.toThrow()
  })

  it('sorts newest first, ties broken by id', () => {
    const out = parse(
      stored([
        makeEntry('b-id', '2025-06-15T12:00:00Z'),
        makeEntry('old', '2025-01-01T00:00:00Z'),
        makeEntry('a-id', '2025-06-15T12:00:00Z'),
        makeEntry('new', '2025-08-01T00:00:00Z'),
      ]),
    )
    expect(out.map((e) => e.id)).toEqual(['new', 'a-id', 'b-id', 'old'])
  })
})

describe('addEntry', () => {
  it('puts the new entry first without mutating the input', () => {
    const list = [typed(makeEntry('one'))]
    const snapshot = JSON.stringify(list)
    const result = addEntry(list, typed(makeEntry('two')))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.entries.map((e) => e.id)).toEqual(['two', 'one'])
      expect(result.entries).not.toBe(list)
    }
    expect(JSON.stringify(list)).toBe(snapshot)
    expect(list).toHaveLength(1)
  })

  it('returns full at 20 and leaves the list unchanged', () => {
    const list = Array.from({ length: 20 }, (_, i) => typed(makeEntry(`id-${i}`)))
    const snapshot = JSON.stringify(list)
    expect(addEntry(list, typed(makeEntry('extra')))).toEqual({ ok: false, reason: 'full' })
    expect(JSON.stringify(list)).toBe(snapshot)
  })

  it('accepts the 20th entry', () => {
    const list = Array.from({ length: 19 }, (_, i) => typed(makeEntry(`id-${i}`)))
    const result = addEntry(list, typed(makeEntry('last')))
    expect(result.ok).toBe(true)
  })
})

describe('removeEntry', () => {
  const list = [typed(makeEntry('one')), typed(makeEntry('two'))]

  it('removes a known id', () => {
    expect(removeEntry(list, 'one').map((e) => e.id)).toEqual(['two'])
    expect(list).toHaveLength(2)
  })

  it('leaves the entries for an unknown id', () => {
    expect(removeEntry(list, 'missing')).toEqual(list)
  })
})

describe('updateNote', () => {
  const list = [typed(makeEntry('one')), typed(makeEntry('two'))]
  const noteOf = (note: string) => updateNote(list, 'one', note)[0].note

  it('trims trailing whitespace', () => {
    expect(noteOf('keep this   \n ')).toBe('keep this')
  })

  it('strips control characters and keeps newlines', () => {
    expect(noteOf('a\u0000b\u001bc\td\ne')).toBe('abcd\ne')
  })

  it('caps at 300 characters', () => {
    expect(noteOf('x'.repeat(500))).toHaveLength(300)
  })

  it('does not leave a lone high surrogate when cutting', () => {
    const text = 'a'.repeat(299) + '\u{1F480}'
    const out = noteOf(text)
    expect(out).toBe('a'.repeat(299))
    const last = out.charCodeAt(out.length - 1)
    expect(last >= 0xd800 && last <= 0xdbff).toBe(false)
  })

  it('keeps a surrogate pair that fits', () => {
    const text = 'a'.repeat(298) + '\u{1F480}'
    expect(noteOf(text)).toBe(text)
  })

  it('does not change other entries and does not mutate the input', () => {
    const before = JSON.stringify(list)
    const out = updateNote(list, 'one', 'new')
    expect(out[1]).toEqual(list[1])
    expect(JSON.stringify(list)).toBe(before)
  })

  it('leaves entries unchanged for an unknown id', () => {
    expect(updateNote(list, 'missing', 'new')).toEqual(list)
  })
})

describe('serializeCrypt and buildCryptExport', () => {
  const list = [typed(makeEntry('b-id', '2025-07-01T00:00:00Z')), typed(makeEntry('a-id'))]

  it('round-trips through parseCrypt', () => {
    expect(parse(serializeCrypt(list))).toEqual(list)
  })

  it('serialises the stored shape', () => {
    expect(JSON.parse(serializeCrypt(list))).toEqual({ version: 1, entries: list })
  })

  it('builds the export shape as valid JSON', () => {
    const text = buildCryptExport(list, '2025-08-01T10:00:00.000Z')
    const data = JSON.parse(text)
    expect(Object.keys(data)).toEqual(['app', 'kind', 'version', 'exportedAt', 'entries'])
    expect(data.app).toBe('Exhume')
    expect(data.kind).toBe('crypt-export')
    expect(data.version).toBe(1)
    expect(data.exportedAt).toBe('2025-08-01T10:00:00.000Z')
    expect(data.entries).toEqual(list)
  })

  it('is deterministic', () => {
    expect(serializeCrypt(list)).toBe(serializeCrypt(list))
    expect(buildCryptExport(list, '2025-08-01T10:00:00Z')).toBe(
      buildCryptExport(list, '2025-08-01T10:00:00Z'),
    )
    expect(parse(serializeCrypt(list))).toEqual(parse(serializeCrypt(list)))
  })
})
