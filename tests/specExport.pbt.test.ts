import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { buildTasksMd } from '../src/lib/specExport'
import type { ExportInput } from '../src/lib/specExport'

const nastyArb = fc.oneof(
  fc.constantFrom(
    '- item',
    '* item',
    '+ item',
    '# heading',
    '> quote',
    '1. first',
    '2) second',
    '[ ] box',
    '[x] done',
    'line one\n- [ ] injected\nline three',
    '\n- [ ] 9. sneaky',
    '```js\ncode\n```',
    '`tick` and ``` fence',
    '',
    '   ',
    '\r\n\t',
  ),
  fc.string(),
)

const inputArb = fc
  .array(fc.record({ action: nastyArb, rationale: nastyArb }), { minLength: 3, maxLength: 7 })
  .map(
    (steps): ExportInput => ({
      owner: 'octo',
      repo: 'cat',
      status: 'DEAD',
      vitals: {
        lastPushDate: '2020-01-01T00:00:00Z',
        archived: false,
        openIssueCount: 1,
        starCount: 2,
        monthsSinceLastPush: 60,
      },
      report: {
        causeOfDeath: 'No commits.',
        severity: 'critical',
        generatedAt: '2025-01-01T00:00:00.000Z',
        steps: steps.map((s, i) => ({ order: i + 1, ...s })),
      },
    }),
  )

describe('specExport properties', () => {
  // Feature: revival-extras, Property 7: tasks equal steps
  // **Validates: Requirements 5.7, 6.3**
  it('buildTasksMd has exactly one checkbox line per step', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const md = buildTasksMd(input)
        const boxes = md.split('\n').filter((l) => /^- \[ \] /.test(l))
        expect(boxes).toHaveLength(input.report.steps.length)
      }),
      { numRuns: 300 },
    )
  })
})
