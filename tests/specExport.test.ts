import { describe, it, expect } from 'vitest'
import {
  buildRequirementsMd,
  buildTasksMd,
  toSingleLine,
} from '../src/lib/specExport'
import type { ExportInput, ExportableRecommendation } from '../src/lib/specExport'
import { buildFallbackReport } from '../src/ai/fallback'

const GENERATED_AT = '2025-03-04T05:06:07.000Z'

function makeInput(
  actions: string[] = ['Assess interest', 'Audit deps', 'Find maintainer'],
  recommendation?: ExportableRecommendation,
  rationales?: string[],
): ExportInput {
  return {
    owner: 'octo',
    repo: 'cat',
    status: 'DEAD',
    vitals: {
      lastPushDate: '2019-01-01T00:00:00Z',
      archived: false,
      openIssueCount: 4,
      starCount: 10,
      monthsSinceLastPush: 70,
    },
    report: {
      causeOfDeath: 'No commits in 70 months.',
      severity: 'critical',
      generatedAt: GENERATED_AT,
      steps: actions.map((action, i) => ({
        order: i + 1,
        action,
        rationale: rationales?.[i] ?? `Because reason ${i + 1}.`,
      })),
      ...(recommendation ? { recommendation } : {}),
    },
  }
}

const lines = (s: string) => s.split('\n')
const boxes = (s: string) => lines(s).filter((l) => /^- \[ \] /.test(l))

describe('buildTasksMd', () => {
  it('has the exact heading structure and one checkbox per step with a rationale', () => {
    const md = buildTasksMd(makeInput())
    const l = lines(md)
    expect(l.slice(0, 4)).toEqual(['# Implementation Plan: octo/cat', '', '## Overview', ''])
    expect(l[5]).toBe('')
    expect(l[6]).toBe('## Tasks')
    expect(l[7]).toBe('')
    expect(boxes(md)).toEqual([
      '- [ ] 1. Assess interest',
      '- [ ] 2. Audit deps',
      '- [ ] 3. Find maintainer',
    ])
    l.forEach((line, i) => {
      if (/^- \[ \] /.test(line)) expect(l[i + 1]).toMatch(/^ {2}- Because reason \d\.$/)
    })
    expect(md.endsWith('\n')).toBe(true)
    expect(md.endsWith('\n\n')).toBe(false)
  })

  it('normalises newlines in actions', () => {
    const md = buildTasksMd(makeInput(['one\ntwo\r\nthree', 'b', 'c']))
    expect(md).toContain('- [ ] 1. one two three\n')
  })
})

describe('buildRequirementsMd', () => {
  it('has the template structure with one Requirement per step', () => {
    const md = buildRequirementsMd(makeInput())
    const l = lines(md)
    expect(l.slice(0, 6)).toEqual([
      '# Requirements Document',
      '',
      '## Introduction',
      '',
      'This spec was exported from an Exhume autopsy of octo/cat, classified DEAD.',
      `Cause of death: No commits in 70 months. Generated ${GENERATED_AT}.`,
    ])
    expect(l).toContain('## Requirements')
    expect(l.filter((x) => x.startsWith('### Requirement '))).toEqual([
      '### Requirement 1: Assess interest',
      '### Requirement 2: Audit deps',
      '### Requirement 3: Find maintainer',
    ])
    expect(md).toContain(
      '**User Story:** As a maintainer, I want to Audit deps, so that the project moves toward revival.',
    )
    expect(md).toContain('#### Acceptance Criteria\n\n1. THE System SHALL Because reason 2.\n')
    expect(md).not.toContain('Resurrection path')
    expect(md.endsWith('\n')).toBe(true)
    expect(md.endsWith('\n\n')).toBe(false)
  })

  it('adds a Resurrection path requirement for adopt-fork', () => {
    const md = buildRequirementsMd(
      makeInput(undefined, { kind: 'adopt-fork', fork: 'zed/cat', reason: 'It is alive.' }),
    )
    expect(lines(md).filter((x) => x.startsWith('### Requirement '))).toHaveLength(4)
    expect(md).toContain('### Requirement 4: Resurrection path')
    expect(md).toContain('adopting the fork zed/cat: It is alive.')
  })

  it('adds a Resurrection path requirement for revive-original', () => {
    const md = buildRequirementsMd(
      makeInput(undefined, { kind: 'revive-original', reason: 'No fork is alive.' }),
    )
    expect(md).toContain('### Requirement 4: Resurrection path')
    expect(md).toContain('reviving the original repository: No fork is alive.')
  })
})

describe('export determinism and dates', () => {
  it('is byte-identical on repeat and only shows generatedAt as a date', () => {
    const input = makeInput(undefined, { kind: 'revive-original', reason: 'r' })
    expect(buildTasksMd(input)).toBe(buildTasksMd(input))
    expect(buildRequirementsMd(input)).toBe(buildRequirementsMd(input))
    for (const md of [buildTasksMd(input), buildRequirementsMd(input)]) {
      const dates = md.match(/\d{4}-\d{2}-\d{2}/g) ?? []
      expect(dates.every((d) => GENERATED_AT.startsWith(d))).toBe(true)
    }
    expect(buildRequirementsMd(input)).toContain(GENERATED_AT)
  })

  it('exports a fallback report', () => {
    const report = buildFallbackReport(
      {
        owner: 'octo',
        repo: 'cat',
        lastPushDate: '2019-01-01T00:00:00Z',
        archived: false,
        openIssueCount: 2,
        starCount: 5,
        monthsSinceLastPush: 70,
      } as Parameters<typeof buildFallbackReport>[0],
      { skipped: true, outdatedDeps: [] } as unknown as Parameters<typeof buildFallbackReport>[1],
    )
    const input: ExportInput = { ...makeInput(), report }
    expect(boxes(buildTasksMd(input))).toHaveLength(report.steps.length)
    expect(
      lines(buildRequirementsMd(input)).filter((x) => x.startsWith('### Requirement ')),
    ).toHaveLength(report.steps.length)
  })
})

describe('toSingleLine and Markdown neutralisation', () => {
  it.each(['- x', '* x', '+ x', '# x', '1. x', '2) x', '[ ] x', '[x] x', '> x', '```\ncode\n```'])(
    'neutralises %j',
    (nasty) => {
      const out = toSingleLine(nasty)
      expect(out).not.toContain('\n')
      expect(out).not.toMatch(/^(?:[-*+#>]|\d+[.)]|\[[ x]\])/)
      expect(out).not.toContain('```')

      const tasks = buildTasksMd(makeInput([nasty, 'b', 'c'], undefined, [nasty, 'y', 'z']))
      expect(boxes(tasks)).toHaveLength(3)
      expect(lines(tasks).filter((x) => /^#{1,6} /.test(x))).toEqual([
        '# Implementation Plan: octo/cat',
        '## Overview',
        '## Tasks',
        '## Notes',
        '## Task Dependency Graph',
      ])
      const req = buildRequirementsMd(makeInput([nasty, 'b', 'c'], undefined, [nasty, 'y', 'z']))
      expect(lines(req).filter((x) => x.startsWith('### Requirement '))).toHaveLength(3)
      expect(lines(req).filter((x) => /^1\. /.test(x))).toHaveLength(3)
      expect(lines(req).filter((x) => /^#{1,2} /.test(x))).toEqual([
        '# Requirements Document',
        '## Introduction',
        '## Requirements',
      ])
    },
  )

  it('escapes a leading marker with a backslash', () => {
    expect(toSingleLine('- x')).toBe('\\- x')
    expect(toSingleLine('1. x')).toBe('1\\. x')
    expect(toSingleLine('[ ] x')).toBe('\\[ ] x')
  })

  it('turns empty and whitespace-only text into the placeholder', () => {
    expect(toSingleLine('')).toBe('(no detail provided)')
    expect(toSingleLine(' \n\t ')).toBe('(no detail provided)')
    expect(buildTasksMd(makeInput(['', ' ', '\n']))).toContain('- [ ] 1. (no detail provided)')
  })
})
