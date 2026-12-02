import { describe, expect, it } from 'vitest'
import {
  ADVISOR_MAX,
  ADVISOR_MIN,
  QUESTION_MAX,
  buildAdvisorPayload,
  canAsk,
  cleanQuestion,
  formatAdvisorLines,
  matchReply,
  toggleSelection,
  validateAsk,
} from '../src/lib/advisor'
import type { AdvisorItem } from '../src/lib/advisor'
import type { CryptEntry } from '../src/lib/crypt'

function makeEntry(
  id: string,
  owner: string,
  repo: string,
  forks?: CryptEntry['forks'],
): CryptEntry {
  return {
    id,
    owner,
    repo,
    savedAt: '2025-06-15T12:00:00Z',
    note: 'worth a look',
    vitals: {
      lastPushDate: '2024-11-15T09:30:00Z',
      archived: false,
      openIssueCount: 4,
      starCount: 128,
      monthsSinceLastPush: 7,
    },
    forks: forks ?? {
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
      overview: { purpose: 'secret purpose', audience: 'secret audience', quickStart: ['x'] },
    },
  }
}

function item(repo: string, verdict: AdvisorItem['verdict'] = 'use'): AdvisorItem {
  return {
    repo,
    verdict,
    alreadyExists: `${repo} exists`,
    risks: `${repo} risks`,
    nextStep: `${repo} next`,
  }
}

function collectKeysAndStrings(value: unknown, keys: string[], strings: string[]): void {
  if (typeof value === 'string') {
    strings.push(value)
  } else if (Array.isArray(value)) {
    for (const v of value) collectKeysAndStrings(v, keys, strings)
  } else if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      keys.push(k)
      collectKeysAndStrings(v, keys, strings)
    }
  }
}

describe('constants and canAsk', () => {
  it('match the design', () => {
    expect(ADVISOR_MIN).toBe(2)
    expect(ADVISOR_MAX).toBe(3)
    expect(QUESTION_MAX).toBe(300)
  })

  it('needs at least 2 entries', () => {
    const a = makeEntry('a', 'o', 'a')
    expect(canAsk([])).toBe(false)
    expect(canAsk([a])).toBe(false)
    expect(canAsk([a, a])).toBe(true)
    expect(canAsk([a, a, a, a])).toBe(true)
  })
})

describe('toggleSelection', () => {
  it('adds at the end', () => {
    expect(toggleSelection(['a'], 'b')).toEqual(['a', 'b'])
  })

  it('removes and keeps order', () => {
    expect(toggleSelection(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
  })

  it('does not add past the default max of 3', () => {
    expect(toggleSelection(['a', 'b', 'c'], 'd')).toEqual(['a', 'b', 'c'])
  })

  it('honours a custom max', () => {
    expect(toggleSelection(['a'], 'b', 1)).toEqual(['a'])
  })

  it('still removes when full', () => {
    expect(toggleSelection(['a', 'b', 'c'], 'c')).toEqual(['a', 'b'])
  })

  it('never mutates the input', () => {
    const input = ['a', 'b']
    const out = toggleSelection(input, 'c')
    expect(input).toEqual(['a', 'b'])
    expect(out).not.toBe(input)
    const full = ['a', 'b', 'c']
    expect(toggleSelection(full, 'd')).not.toBe(full)
    expect(toggleSelection(input, 'a')).not.toBe(input)
    expect(input).toEqual(['a', 'b'])
  })
})

describe('cleanQuestion', () => {
  it('collapses whitespace and trims', () => {
    expect(cleanQuestion('  which \n\t one   to fork?  ')).toBe('which one to fork?')
  })

  it('removes control characters', () => {
    expect(cleanQuestion('a\u0000b\u0007c\u007fd')).toBe('abcd')
  })

  it('caps at 300 code units', () => {
    expect(cleanQuestion('x'.repeat(500))).toHaveLength(300)
    expect(cleanQuestion('x'.repeat(300))).toHaveLength(300)
  })

  it('does not split a surrogate pair at the cut', () => {
    const out = cleanQuestion('a'.repeat(299) + '\u{1F480}')
    expect(out).toBe('a'.repeat(299))
    const last = out.charCodeAt(out.length - 1)
    expect(last >= 0xd800 && last <= 0xdbff).toBe(false)
  })

  it('keeps a surrogate pair that fits', () => {
    const text = 'a'.repeat(298) + '\u{1F480}'
    expect(cleanQuestion(text)).toBe(text)
  })

  it('returns an empty string for blank input', () => {
    expect(cleanQuestion(' \n\t \u0000 ')).toBe('')
  })
})

describe('validateAsk', () => {
  it('asks for two or three graves when the count is out of range', () => {
    expect(validateAsk(0, 'q')).toBe('pick two or three graves.')
    expect(validateAsk(1, 'q')).toBe('pick two or three graves.')
    expect(validateAsk(4, 'q')).toBe('pick two or three graves.')
  })

  it('asks for a question when it is empty after cleaning', () => {
    expect(validateAsk(2, '')).toBe('ask a question first.')
    expect(validateAsk(3, ' \n\u0001 ')).toBe('ask a question first.')
  })

  it('checks the count before the question', () => {
    expect(validateAsk(1, '')).toBe('pick two or three graves.')
  })

  it('returns null when valid', () => {
    expect(validateAsk(2, 'which?')).toBeNull()
    expect(validateAsk(3, 'which?')).toBeNull()
  })
})

describe('buildAdvisorPayload', () => {
  const entries = [
    makeEntry('id-one', 'lanternworks', 'lantern'),
    makeEntry('id-two', 'ghostco', 'wisp', { status: 'skipped' }),
  ]

  it('has only the allowed keys', () => {
    const p = buildAdvisorPayload(entries, 'which one?')
    expect(Object.keys(p)).toEqual(['question', 'repos'])
    expect(p.question).toBe('which one?')
    for (const r of p.repos) {
      expect(Object.keys(r)).toEqual(['repo', 'savedAt', 'vitals', 'forks', 'report', 'note'])
      expect(Object.keys(r.vitals)).toEqual([
        'lastPushDate',
        'archived',
        'openIssueCount',
        'starCount',
        'monthsSinceLastPush',
      ])
      expect(Object.keys(r.report)).toEqual(['causeOfDeath', 'severity', 'steps'])
      expect(Object.keys(r.report.steps[0])).toEqual(['order', 'action', 'rationale'])
    }
    expect(p.repos[0].repo).toBe('lanternworks/lantern')
    expect(p.repos[0].note).toBe('worth a look')
  })

  it('carries no ids, URLs or overview anywhere', () => {
    const p = buildAdvisorPayload(entries, 'which one?')
    const keys: string[] = []
    const strings: string[] = []
    collectKeysAndStrings(p, keys, strings)
    expect(keys).not.toContain('id')
    expect(keys).not.toContain('htmlUrl')
    expect(keys).not.toContain('overview')
    expect(strings.some((s) => s.startsWith('http'))).toBe(false)
    expect(strings).not.toContain('id-one')
    expect(JSON.stringify(p)).not.toContain('secret purpose')
  })

  it('summarises available forks relative to savedAt', () => {
    const p = buildAdvisorPayload(entries, 'q')
    expect(p.repos[0].forks).toEqual({
      status: 'available',
      livingCount: 1,
      top: [{ owner: 'someone', name: 'lantern', stars: 3, monthsSincePush: 1 }],
    })
  })

  it('turns skipped forks into unavailable', () => {
    const p = buildAdvisorPayload(entries, 'q')
    expect(p.repos[1].forks).toEqual({ status: 'unavailable' })
  })

  it('includes the recommendation when present', () => {
    const e = makeEntry('id-r', 'o', 'r')
    e.report.recommendation = { verdict: 'revive', reasoning: 'ok' } as never
    const p = buildAdvisorPayload([e, entries[0]], 'q')
    expect(p.repos[0].report.recommendation).toEqual({ verdict: 'revive', reasoning: 'ok' })
  })

  it('cleans the question', () => {
    expect(buildAdvisorPayload(entries, '  a \n b ').question).toBe('a b')
  })

  it('is deterministic and does not mutate the input', () => {
    const before = JSON.stringify(entries)
    const a = buildAdvisorPayload(entries, 'which one?')
    const b = buildAdvisorPayload(entries, 'which one?')
    expect(a).toEqual(b)
    expect(JSON.stringify(entries)).toBe(before)
  })
})

describe('matchReply', () => {
  const chosen = ['Owner/Alpha', 'owner/beta', 'owner/gamma']

  it('accepts the exact set and returns items in the chosen order', () => {
    const reply = {
      repos: [item('owner/gamma', 'skip'), item('owner/alpha', 'watch'), item('owner/beta')],
      overall: 'fine',
    }
    const out = matchReply(reply, chosen)
    expect(out.ok).toBe(true)
    if (out.ok) {
      expect(out.items.map((i) => i.repo)).toEqual(['owner/alpha', 'owner/beta', 'owner/gamma'])
      expect(out.overall).toBe('fine')
    }
  })

  it('ignores letter case', () => {
    const reply = {
      repos: [item('OWNER/ALPHA'), item('Owner/Beta'), item('OWNER/gamma')],
      overall: 'fine',
    }
    expect(matchReply(reply, chosen).ok).toBe(true)
  })

  it('rejects a missing repo', () => {
    const reply = { repos: [item('owner/alpha'), item('owner/beta')], overall: 'x' }
    expect(matchReply(reply, chosen)).toEqual({ ok: false })
  })

  it('rejects an extra repo', () => {
    const reply = {
      repos: [item('owner/alpha'), item('owner/beta'), item('owner/gamma'), item('owner/delta')],
      overall: 'x',
    }
    expect(matchReply(reply, chosen)).toEqual({ ok: false })
  })

  it('rejects a wrong repo of the right count', () => {
    const reply = {
      repos: [item('owner/alpha'), item('owner/beta'), item('owner/delta')],
      overall: 'x',
    }
    expect(matchReply(reply, chosen)).toEqual({ ok: false })
  })

  it('rejects a duplicate repo', () => {
    const reply = {
      repos: [item('owner/alpha'), item('OWNER/ALPHA'), item('owner/beta')],
      overall: 'x',
    }
    expect(matchReply(reply, chosen)).toEqual({ ok: false })
  })

  it('does not mutate the reply', () => {
    const reply = { repos: [item('owner/beta'), item('owner/alpha')], overall: 'x' }
    const before = JSON.stringify(reply)
    matchReply(reply, ['owner/alpha', 'owner/beta'])
    expect(JSON.stringify(reply)).toBe(before)
  })
})

describe('formatAdvisorLines', () => {
  it('gives the exact lines', () => {
    const items: AdvisorItem[] = [
      {
        repo: 'a/one',
        verdict: 'use',
        alreadyExists: 'a fork\nexists',
        risks: 'old   deps',
        nextStep: 'bump them',
      },
      {
        repo: 'b/two',
        verdict: 'skip',
        alreadyExists: 'nothing',
        risks: 'archived',
        nextStep: 'leave it',
      },
    ]
    expect(formatAdvisorLines(items, 'pick\n one.')).toEqual([
      'a/one: USE',
      '  already exists: a fork exists',
      '  risks: old deps',
      '  next step: bump them',
      'b/two: SKIP',
      '  already exists: nothing',
      '  risks: archived',
      '  next step: leave it',
      '',
      'overall: pick one.',
    ])
  })

  it('uppercases watch', () => {
    expect(formatAdvisorLines([item('a/b', 'watch')], 'x')[0]).toBe('a/b: WATCH')
  })
})
