import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { autopsyReportSchema } from '../src/ai/schema'
import type { ReportValidator } from '../src/lib/caseFile'
import { parseProjects, serializeProjects } from '../src/lib/projects'
import type { Assessment, AssessmentRepoItem, Project, ProjectRepo } from '../src/lib/projects'

const assessmentValidator: ReportValidator<Assessment> = {
  safeParse(input) {
    const a = input as Assessment | null
    const ok = typeof a === 'object' && a !== null && Array.isArray(a.repos) && typeof a.overall === 'string'
    return ok ? { success: true, data: a } : { success: false }
  },
}

const isoArb = fc
  .integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2030, 0, 1) })
  .map((ms) => new Date(ms).toISOString())
const idArb = fc.stringMatching(/^[A-Za-z0-9-]{1,12}$/)
const nameArb = fc.stringMatching(/^[A-Za-z0-9._-]{1,12}$/)
const countArb = fc.nat({ max: 5000 })
const textArb = fc.stringMatching(/^[A-Za-z0-9 .,]{1,30}$/).filter((s) => s.trim() === s)

const vitalsArb = fc.record({
  lastPushDate: isoArb,
  archived: fc.boolean(),
  openIssueCount: countArb,
  starCount: countArb,
  monthsSinceLastPush: fc.nat({ max: 200 }),
})

const forkArb = fc.record({
  owner: nameArb,
  name: nameArb,
  htmlUrl: nameArb.map((n) => `https://github.com/${n}/${n}`),
  starCount: countArb,
  lastPushDate: isoArb,
  archived: fc.boolean(),
})

const forksArb = fc.oneof(
  fc.constant({ status: 'skipped' as const }),
  fc
    .tuple(fc.array(forkArb, { maxLength: 3 }), fc.nat({ max: 5 }), fc.nat({ max: 5 }))
    .map(([living, extraLiving, extraInspected]) => ({
      status: 'available' as const,
      living,
      livingTotal: living.length + extraLiving,
      inspected: living.length + extraLiving + extraInspected,
    })),
)

const stepArb = fc.record({
  order: fc.integer({ min: 1, max: 9 }),
  action: textArb,
  rationale: textArb,
})

const reportArb = fc.record({
  causeOfDeath: textArb,
  severity: fc.constantFrom('critical' as const, 'serious' as const, 'stable' as const),
  steps: fc.array(stepArb, { minLength: 3, maxLength: 7 }),
  generatedAt: isoArb,
})

const repoArb: fc.Arbitrary<ProjectRepo> = fc.record({
  id: idArb,
  sourceId: idArb,
  owner: nameArb,
  repo: nameArb,
  savedAt: isoArb,
  addedAt: isoArb,
  note: fc.stringMatching(/^[A-Za-z0-9 ]{0,20}$/),
  vitals: vitalsArb,
  forks: forksArb,
  report: reportArb,
})

const repoItemArb: fc.Arbitrary<AssessmentRepoItem> = fc.record({
  repo: textArb,
  verdict: fc.constantFrom('use' as const, 'watch' as const, 'skip' as const),
  alreadyExists: textArb,
  fitsIdea: textArb,
  doesNotFit: textArb,
})

const assessmentArb: fc.Arbitrary<Assessment> = fc.record({
  readiness: fc.constantFrom('start-now' as const, 'start-with-caution' as const, 'not-yet' as const),
  readinessReason: textArb,
  firstSteps: fc.array(textArb, { maxLength: 5 }),
  repos: fc.array(repoItemArb, { maxLength: 4 }),
  missing: fc.array(textArb, { maxLength: 5 }),
  checkOut: fc.array(textArb, { maxLength: 5 }),
  beforeYouDecide: fc.array(textArb, { maxLength: 5 }),
  overall: textArb,
})

// Distinct project ids and distinct repo ids within a project, as the store guarantees.
const projectArb: fc.Arbitrary<Project> = fc
  .record({
    id: idArb,
    name: fc.stringMatching(/^[A-Za-z0-9]{1,8}( [A-Za-z0-9]{1,8}){0,3}$/),
    idea: fc.stringMatching(/^[A-Za-z0-9.,]{1,20}(\n[A-Za-z0-9.,]{1,20}){0,2}$/),
    createdAt: isoArb,
    updatedAt: isoArb,
    repos: fc.uniqueArray(repoArb, { selector: (r) => r.id, maxLength: 10 }),
    lastAnswer: fc.option(
      fc.record({
        assessment: assessmentArb,
        answeredAt: isoArb,
        repoIds: fc.array(idArb, { maxLength: 10 }),
        idea: textArb,
      }),
      { nil: undefined },
    ),
  })
  .map(({ lastAnswer, ...rest }): Project => (lastAnswer ? { ...rest, lastAnswer } : rest))

const projectsArb = fc.uniqueArray(projectArb, { selector: (p) => p.id, maxLength: 10 })

describe('Project_Store round trip', () => {
  // Feature: crypt-projects, Property 18: The Project_Store round-trips
  it('parseProjects(serializeProjects(list)) equals the list', () => {
    // **Validates: Requirements 8.13, 8.14**
    fc.assert(
      fc.property(projectsArb, (list) => {
        expect(parseProjects(serializeProjects(list), autopsyReportSchema, assessmentValidator)).toEqual(list)
      }),
      { numRuns: 100 },
    )
  })
})
