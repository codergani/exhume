import { describe, it, expect } from 'vitest'
import { reportLines, reportHeadings, FALLBACK_MARKER } from '../src/ui/lines'
import type { AutopsyReport } from '../src/ai/fallback'

const base: AutopsyReport = {
  causeOfDeath: 'No commits in 50 months.',
  severity: 'critical',
  steps: [
    { order: 1, action: 'Assess interest', rationale: 'Stars matter.' },
    { order: 2, action: 'Audit deps', rationale: 'Manual audit.' },
  ],
  generatedAt: '2024-01-01T00:00:00.000Z',
}

describe('reportLines', () => {
  it('without overview matches the pre-feature output exactly', () => {
    expect(reportLines(base)).toEqual([
      'CAUSE OF DEATH',
      'No commits in 50 months.',
      '',
      'SEVERITY: CRITICAL',
      '',
      'RESURRECTION PLAN',
      '1. Assess interest',
      '   Stars matter.',
      '2. Audit deps',
      '   Manual audit.',
    ])
  })

  it('puts the overview block before CAUSE OF DEATH with numbered steps', () => {
    const lines = reportLines({
      ...base,
      overview: { purpose: 'Parses things', audience: 'Developers', quickStart: ['npm i', 'npm start'] },
    })
    expect(lines.slice(0, 8)).toEqual([
      'OVERVIEW',
      'Purpose: Parses things',
      'Audience: Developers',
      'Quick start:',
      '  1. npm i',
      '  2. npm start',
      '',
      'CAUSE OF DEATH',
    ])
  })

  it('collapses whitespace and newlines to single spaces', () => {
    const lines = reportLines({
      ...base,
      overview: { purpose: '  a\n\n  b\t c ', audience: 'x\ny', quickStart: ['run\n  it'] },
    })
    expect(lines[1]).toBe('Purpose: a b c')
    expect(lines[2]).toBe('Audience: x y')
    expect(lines[4]).toBe('  1. run it')
  })

  it('prints no Quick start line for an empty list', () => {
    const lines = reportLines({
      ...base,
      overview: { purpose: 'p', audience: 'a', quickStart: [] },
    })
    expect(lines.slice(0, 5)).toEqual(['OVERVIEW', 'Purpose: p', 'Audience: a', '', 'CAUSE OF DEATH'])
    expect(lines.some((l) => l.includes('Quick start'))).toBe(false)
  })

  it('keeps the marker first, then OVERVIEW', () => {
    const lines = reportLines(
      { ...base, overview: { purpose: 'p', audience: 'a', quickStart: [] } },
      true,
    )
    expect(lines[0]).toBe(FALLBACK_MARKER)
    expect(lines[1]).toBe('')
    expect(lines[2]).toBe('OVERVIEW')
  })
})

describe('report headings by status', () => {
  it.each([
    ['DEAD', 0],
    ['DEAD', 30],
    ['DYING', 14],
    ['DYING', 5],
  ] as const)('%s at %i months keeps CAUSE OF DEATH and RESURRECTION PLAN', (status, months) => {
    expect(reportHeadings(status, months)).toEqual({ cause: 'CAUSE OF DEATH', plan: 'RESURRECTION PLAN' })
  })

  it.each([0, 1, 2])('ALIVE at %i months uses WHAT TO WATCH and CARE PLAN', (months) => {
    expect(reportHeadings('ALIVE', months)).toEqual({ cause: 'WHAT TO WATCH', plan: 'CARE PLAN' })
  })

  it.each([3, 7, 11])('hibernating (ALIVE at %i months) uses WHAT TO WATCH and WAKE-UP PLAN', (months) => {
    expect(reportHeadings('ALIVE', months)).toEqual({ cause: 'WHAT TO WATCH', plan: 'WAKE-UP PLAN' })
  })

  it('reportLines prints the given headings in place of the defaults', () => {
    const lines = reportLines(base, false, reportHeadings('ALIVE', 1))
    expect(lines[0]).toBe('WHAT TO WATCH')
    expect(lines).toContain('CARE PLAN')
    expect(lines).not.toContain('CAUSE OF DEATH')
    expect(lines).not.toContain('RESURRECTION PLAN')
  })

  it('reportLines with hibernating headings prints WAKE-UP PLAN before the steps', () => {
    const lines = reportLines(base, false, reportHeadings('ALIVE', 7))
    expect(lines[0]).toBe('WHAT TO WATCH')
    expect(lines[lines.indexOf('WAKE-UP PLAN') + 1]).toBe('1. Assess interest')
  })

  it('reportLines with DEAD headings equals the default output', () => {
    expect(reportLines(base, true, reportHeadings('DEAD', 30))).toEqual(reportLines(base, true))
  })

  it('headings follow the marker and the overview block', () => {
    const lines = reportLines(
      { ...base, overview: { purpose: 'p', audience: 'a', quickStart: [] } },
      true,
      reportHeadings('ALIVE', 1),
    )
    expect(lines.slice(0, 7)).toEqual([FALLBACK_MARKER, '', 'OVERVIEW', 'Purpose: p', 'Audience: a', '', 'WHAT TO WATCH'])
  })
})

import { progressLines } from '../src/ui/lines'
import { DEP_ROT_PENDING_LINE } from '../src/lib/depRot'

describe('progressLines dependency rot line', () => {
  it('EXAMINING shows the pending line third', () => {
    const lines = progressLines('EXAMINING')
    expect(lines).toHaveLength(3)
    expect(lines[2]).toBe(DEP_ROT_PENDING_LINE)
  })

  it('CONSULTING contains the supplied line', () => {
    const line = '  dependency rot: none of 3 checked are behind'
    const lines = progressLines('CONSULTING', line)
    expect(lines).toContain(line)
    expect(lines).toHaveLength(4)
  })

  it('other stages are unchanged', () => {
    expect(progressLines('IDLE')).toEqual([])
    expect(progressLines('FETCHING')).toEqual(['> fetching vitals from GitHub\u2026'])
    expect(progressLines('EXAMINING')[1]).toBe('> examining the remains\u2026')
    expect(progressLines('RESULTS')[3]).toBe('> consulting the spirits\u2026')
  })
})

describe('progressLines elapsed seconds', () => {
  it.each([0, 12])('CONSULTING with %i appends the seconds to the consulting line', (n) => {
    const lines = progressLines('CONSULTING', DEP_ROT_PENDING_LINE, n)
    expect(lines[3]).toBe(`> consulting the spirits\u2026 ${n}s`)
    expect(lines).toHaveLength(4)
  })

  it('CONSULTING without the argument is unchanged', () => {
    expect(progressLines('CONSULTING')[3]).toBe('> consulting the spirits\u2026')
  })

  it('RESULTS with a number shows no seconds', () => {
    expect(progressLines('RESULTS', DEP_ROT_PENDING_LINE, 5)[3]).toBe('> consulting the spirits\u2026')
  })
})
