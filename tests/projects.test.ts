import { describe, expect, it } from 'vitest'
import { autopsyReportSchema } from '../src/ai/schema'
import type { CryptEntry } from '../src/lib/crypt'
import {
  DEFAULT_QUESTION,
  addRepo,
  buildProjectPayload,
  canAddRepo,
  canAsk,
  canCreateProject,
  cleanIdea,
  cleanName,
  cleanQuestion,
  createProject,
  duplicateCounts,
  formatAssessment,
  hasLinkLikeCheckOut,
  isStale,
  labelRepos,
  matchProjectReply,
  offerableEntries,
  parseProjects,
  removeProject,
  removeRepo,
  serializeProjects,
  slugify,
  sortProjects,
  updateProject,
  withLastAnswer,
} from '../src/lib/projects'
import type { Assessment, Project, ProjectRepo } from '../src/lib/projects'
import type { ReportValidator } from '../src/lib/caseFile'

// Injected stand-in for projectReplySchema (task 3): checks only what the parser relies on.
const assessmentValidator: ReportValidator<Assessment> = {
  safeParse(input) {
    const a = input as Assessment | null
    const ok =
      typeof a === 'object' &&
      a !== null &&
      typeof a.overall === 'string' &&
      Array.isArray(a.repos) &&
      Array.isArray(a.firstSteps)
    return ok ? { success: true, data: a } : { success: false }
  },
}

const T0 = '2025-01-01T00:00:00.000Z'
const T1 = '2025-01-02T00:00:00.000Z'

function entry(id = 'e1', owner = 'acme', repo = 'lantern', savedAt = '2024-12-01T00:00:00Z'): CryptEntry {
  return {
    id,
    owner,
    repo,
    savedAt,
    note: 'a note',
    vitals: {
      lastPushDate: '2024-01-15T00:00:00Z',
      archived: false,
      openIssueCount: 3,
      starCount: 120,
      monthsSinceLastPush: 10,
    },
    forks: {
      status: 'available',
      living: [
        {
          owner: 'bob',
          name: 'lantern',
          htmlUrl: 'https://github.com/bob/lantern',
          starCount: 5,
          lastPushDate: '2024-11-01T00:00:00Z',
          archived: false,
        },
      ],
      inspected: 4,
      livingTotal: 1,
    },
    report: {
      causeOfDeath: 'Quiet.',
      severity: 'serious',
      steps: [
        { order: 1, action: 'a', rationale: 'r' },
        { order: 2, action: 'b', rationale: 's' },
        { order: 3, action: 'c', rationale: 't' },
      ],
      generatedAt: '2024-12-01T00:00:05Z',
    },
  }
}

function pr(id: string, owner = 'acme', repo = 'lantern', sourceId = 'e1'): ProjectRepo {
  const e = entry(sourceId, owner, repo)
  return { ...e, id, sourceId, addedAt: T0 }
}

function project(over: Partial<Project> = {}): Project {
  return { id: 'p1', name: 'Idea', idea: 'build a thing', createdAt: T0, updatedAt: T0, repos: [], ...over }
}

function assessment(over: Partial<Assessment> = {}): Assessment {
  return {
    readiness: 'start-with-caution',
    readinessReason: 'mostly there',
    firstSteps: ['one', 'two', 'three'],
    repos: [
      { repo: 'acme/lantern', verdict: 'use', alreadyExists: 'sync', fitsIdea: 'yes', doesNotFit: 'no ui' },
      { repo: 'bob/torch', verdict: 'skip', alreadyExists: 'none', fitsIdea: 'no', doesNotFit: 'all' },
    ],
    missing: ['auth'],
    checkOut: ['offline sync libs'],
    beforeYouDecide: ['license'],
    overall: 'ok',
    ...over,
  }
}

describe('cleaning', () => {
  it('cleanName collapses whitespace, strips controls and trims', () => {
    expect(cleanName('  a \t\n b\u0001c  ')).toBe('a bc')
  })
  it('cleanName cuts to 60 without splitting a surrogate pair', () => {
    const raw = 'x'.repeat(59) + '😀'
    const out = cleanName(raw)
    expect(out).toBe('x'.repeat(59))
    expect(cleanName('y'.repeat(100))).toHaveLength(60)
  })
  it('cleanIdea keeps newlines, strips other controls and cuts to 1000', () => {
    expect(cleanIdea('  a\nb\u0000c\r  ')).toBe('a\nbc')
    expect(cleanIdea('z'.repeat(1200))).toHaveLength(1000)
    expect(cleanIdea('q'.repeat(999) + '😀')).toBe('q'.repeat(999))
  })
  it('cleanQuestion collapses whitespace and cuts to 300', () => {
    expect(cleanQuestion(' a\n\nb ')).toBe('a b')
    expect(cleanQuestion('w'.repeat(400))).toHaveLength(300)
  })
  it('is idempotent on a sample', () => {
    const raw = '  messy \n\t input\u0007 '
    expect(cleanName(cleanName(raw))).toBe(cleanName(raw))
    expect(cleanIdea(cleanIdea(raw))).toBe(cleanIdea(raw))
  })
})

describe('project lifecycle', () => {
  it('creates with cleaned values and equal timestamps', () => {
    const r = createProject([], '  My  name ', ' idea ', 'p1', T0)
    expect(r).toEqual({
      ok: true,
      projects: [{ id: 'p1', name: 'My name', idea: 'idea', createdAt: T0, updatedAt: T0, repos: [] }],
    })
  })
  it('rejects empty name or idea and a full store', () => {
    expect(createProject([], '   ', 'idea', 'p', T0)).toEqual({ ok: false, reason: 'invalid' })
    expect(createProject([], 'n', '\u0001 ', 'p', T0)).toEqual({ ok: false, reason: 'invalid' })
    const ten = Array.from({ length: 10 }, (_, i) => project({ id: `p${i}` }))
    expect(createProject(ten, 'n', 'i', 'new', T0)).toEqual({ ok: false, reason: 'full' })
    expect(canCreateProject(9)).toBe(true)
    expect(canCreateProject(10)).toBe(false)
  })
  it('does not mutate its input', () => {
    const list = [project()]
    createProject(list, 'n', 'i', 'x', T0)
    expect(list).toEqual([project()])
  })
  it('updates only name, idea and updatedAt', () => {
    const p = project({ repos: [pr('r1')] })
    const r = updateProject([p], 'p1', ' New ', ' idea2 ', T1)
    expect(r).toEqual({ ok: true, projects: [{ ...p, name: 'New', idea: 'idea2', updatedAt: T1 }] })
  })
  it('update rejects invalid and unknown', () => {
    expect(updateProject([project()], 'p1', '', 'i', T1)).toEqual({ ok: false, reason: 'invalid' })
    expect(updateProject([project()], 'zz', 'n', 'i', T1)).toEqual({ ok: false, reason: 'not-found' })
  })
  it('removes by id', () => {
    expect(removeProject([project({ id: 'a' }), project({ id: 'b' })], 'a').map((p) => p.id)).toEqual(['b'])
  })
  it('sorts by updatedAt desc then id asc without mutating', () => {
    const list = [
      project({ id: 'b', updatedAt: T0 }),
      project({ id: 'c', updatedAt: T1 }),
      project({ id: 'a', updatedAt: T0 }),
    ]
    expect(sortProjects(list).map((p) => p.id)).toEqual(['c', 'a', 'b'])
    expect(list.map((p) => p.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('repo snapshots', () => {
  it('addRepo copies the entry, sets sourceId, addedAt and updatedAt', () => {
    const e = entry()
    const r = addRepo(project(), e, 'r1', T1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const snap = r.project.repos[0]
    expect(snap).toMatchObject({ id: 'r1', sourceId: 'e1', addedAt: T1, owner: 'acme', repo: 'lantern', note: 'a note' })
    expect(snap.report).toEqual(e.report)
    expect(snap.report).not.toBe(e.report)
    expect(r.project.updatedAt).toBe(T1)
  })
  it('addRepo rejects the same source entry and a full project', () => {
    const p = project({ repos: [pr('r1')] })
    expect(addRepo(p, entry(), 'r2', T1)).toEqual({ ok: false, reason: 'duplicate' })
    const full = project({ repos: Array.from({ length: 10 }, (_, i) => pr(`r${i}`, 'o', 'n', `s${i}`)) })
    expect(addRepo(full, entry('new'), 'rx', T1)).toEqual({ ok: false, reason: 'full' })
    expect(canAddRepo(9)).toBe(true)
    expect(canAddRepo(10)).toBe(false)
  })
  it('addRepo allows the same repo saved again', () => {
    const p = project({ repos: [pr('r1')] })
    expect(addRepo(p, entry('e2', 'acme', 'lantern', '2025-02-01T00:00:00Z'), 'r2', T1).ok).toBe(true)
  })
  it('removeRepo removes only that snapshot', () => {
    const p = project({ repos: [pr('r1'), pr('r2', 'o', 'n', 's2')] })
    expect(removeRepo(p, 'r1').repos.map((r) => r.id)).toEqual(['r2'])
    expect(removeRepo(p, 'r1', T1).updatedAt).toBe(T1)
    expect(p.repos).toHaveLength(2)
  })
  it('offerableEntries hides copied entries but offers a same-repo re-save', () => {
    const p = project({ repos: [pr('r1')] })
    const same = entry('e1')
    const resaved = entry('e2', 'acme', 'lantern', '2025-02-01T00:00:00Z')
    const sameIdNewSave = entry('e1', 'acme', 'lantern', '2025-03-01T00:00:00Z')
    const other = entry('e3', 'zed', 'x')
    expect(offerableEntries(p, [same, resaved, sameIdNewSave, other])).toEqual([resaved, sameIdNewSave, other])
  })
  it('duplicateCounts counts case-insensitively and omits singles', () => {
    const counts = duplicateCounts([pr('1', 'Acme', 'Lantern'), pr('2', 'acme', 'lantern'), pr('3', 'zed', 'x')])
    expect([...counts]).toEqual([['acme/lantern', 2]])
  })
  it('labelRepos numbers later duplicates, mixed case', () => {
    const labels = labelRepos([
      pr('1', 'Acme', 'Lantern'),
      pr('2', 'zed', 'x'),
      pr('3', 'acme', 'lantern'),
      pr('4', 'ACME', 'LANTERN'),
    ])
    expect(labels).toEqual(['Acme/Lantern', 'zed/x', 'acme/lantern (2)', 'ACME/LANTERN (3)'])
    expect(new Set(labels.map((l) => l.toLowerCase())).size).toBe(4)
  })
})

describe('canAsk and payload', () => {
  it('needs two repos and a non-empty idea', () => {
    expect(canAsk(project({ repos: [pr('1')] }))).toBe(false)
    expect(canAsk(project({ repos: [pr('1'), pr('2')], idea: ' \u0001 ' }))).toBe(false)
    expect(canAsk(project({ repos: [pr('1'), pr('2')] }))).toBe(true)
  })
  const p = project({
    repos: [
      { ...pr('1'), note: '' },
      { ...pr('2', 'acme', 'Lantern', 'e2'), forks: { status: 'skipped' } },
    ],
  })
  it('builds the allowed fields only, with labels and default question', () => {
    const payload = buildProjectPayload(p, '   ')
    expect(Object.keys(payload)).toEqual(['idea', 'question', 'repos'])
    expect(payload.question).toBe(DEFAULT_QUESTION)
    expect(payload.repos.map((r) => r.repo)).toEqual(['acme/lantern', 'acme/Lantern (2)'])
    expect(Object.keys(payload.repos[0]).sort()).toEqual(['forks', 'note', 'repo', 'report', 'savedAt', 'vitals'])
    expect(payload.repos[0].note).toBe('')
    expect(payload.repos[1].forks).toEqual({ status: 'unavailable' })
    expect(payload.repos[0].forks).toMatchObject({ status: 'available', livingCount: 1 })
  })
  it('omits ids, names, urls and overview text', () => {
    const json = JSON.stringify(buildProjectPayload(p, 'q'))
    for (const bad of ['"id"', 'sourceId', 'addedAt', 'Idea"', 'github.com', 'htmlUrl', 'overview', 'readme']) {
      expect(json).not.toContain(bad)
    }
    expect(json).toContain('"question":"q"')
  })
  it('is deterministic', () => {
    expect(JSON.stringify(buildProjectPayload(p, 'q'))).toBe(JSON.stringify(buildProjectPayload(p, 'q')))
  })
})

describe('matchProjectReply and links', () => {
  const labels = ['acme/lantern', 'bob/torch']
  it('matches any order and case, returning labels in project order', () => {
    const a = assessment()
    const reply = assessment({ repos: [{ ...a.repos[1], repo: 'BOB/Torch' }, { ...a.repos[0], repo: 'Acme/LANTERN' }] })
    const r = matchProjectReply(reply, labels)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.assessment.repos.map((x) => x.repo)).toEqual(labels)
  })
  it('fails on missing, extra and repeated labels', () => {
    const a = assessment()
    expect(matchProjectReply(assessment({ repos: [a.repos[0]] }), labels).ok).toBe(false)
    expect(matchProjectReply(assessment({ repos: [...a.repos, { ...a.repos[0], repo: 'x/y' }] }), labels).ok).toBe(false)
    expect(matchProjectReply(assessment({ repos: [a.repos[0], { ...a.repos[0], repo: 'ACME/lantern' }] }), labels).ok).toBe(false)
    expect(matchProjectReply(assessment({ repos: [a.repos[0], { ...a.repos[1], repo: 'x/y' }] }), labels).ok).toBe(false)
  })
  it('detects link-like checkOut items', () => {
    expect(hasLinkLikeCheckOut(['plain', 'see HTTPS://x.io'])).toBe(true)
    expect(hasLinkLikeCheckOut(['go to WWW.example.com'])).toBe(true)
    expect(hasLinkLikeCheckOut(['http://a'])).toBe(true)
    expect(hasLinkLikeCheckOut(['sync libraries', 'wwwidgets'])).toBe(false)
    expect(hasLinkLikeCheckOut([])).toBe(false)
  })
})

describe('formatAssessment', () => {
  it('prints the exact line order', () => {
    expect(formatAssessment(assessment({ readinessReason: 'mostly\n there' }))).toEqual([
      'can you start: START WITH CAUTION',
      'why: mostly there',
      '',
      'first steps:',
      '  1. one',
      '  2. two',
      '  3. three',
      '',
      'acme/lantern: USE',
      '  already exists: sync',
      '  fits your idea: yes',
      '  does not fit: no ui',
      'bob/torch: SKIP',
      '  already exists: none',
      '  fits your idea: no',
      '  does not fit: all',
      '',
      'missing:',
      '  - auth',
      'check out (search ideas, not links):',
      '  - offline sync libs',
      'before you decide:',
      '  - license',
      '',
      'overall: ok',
    ])
  })
  it('prints nothing flagged for empty sections', () => {
    const lines = formatAssessment(assessment({ firstSteps: [], missing: [], checkOut: [], beforeYouDecide: [] }))
    expect(lines.filter((l) => l === '  nothing flagged.')).toHaveLength(4)
  })
  it('handles empty repos with no double blank lines', () => {
    const lines = formatAssessment(assessment({ repos: [], readiness: 'not-yet' }))
    expect(lines[0]).toBe('can you start: NOT YET')
    expect(lines.some((l) => l.endsWith(': USE'))).toBe(false)
    for (let i = 1; i < lines.length; i++) expect(lines[i] === '' && lines[i - 1] === '').toBe(false)
    expect(lines.filter((l) => l === '')).toHaveLength(3)
  })
  it('collapses multi-line values', () => {
    const a = assessment({ overall: 'x\n\n y' })
    expect(formatAssessment(a).at(-1)).toBe('overall: x y')
  })
})

describe('last answer and staleness', () => {
  const p = project({ repos: [pr('r1'), pr('r2', 'o', 'n', 's2')] })
  it('withLastAnswer replaces wholesale', () => {
    const first = withLastAnswer(p, assessment(), T0)
    const second = withLastAnswer(first, assessment({ overall: 'new' }), T1)
    expect(second.lastAnswer).toEqual({
      assessment: assessment({ overall: 'new' }),
      answeredAt: T1,
      repoIds: ['r1', 'r2'],
      idea: 'build a thing',
    })
    expect(p.lastAnswer).toBeUndefined()
  })
  it('isStale tracks idea and repo set, ignoring order and outer whitespace', () => {
    const answered = withLastAnswer(p, assessment(), T0)
    const last = answered.lastAnswer!
    expect(isStale(answered, last)).toBe(false)
    expect(isStale({ ...answered, idea: '  build a thing ' }, last)).toBe(false)
    expect(isStale({ ...answered, repos: [...answered.repos].reverse() }, last)).toBe(false)
    expect(isStale({ ...answered, idea: 'other' }, last)).toBe(true)
    expect(isStale({ ...answered, repos: [answered.repos[0]] }, last)).toBe(true)
    expect(isStale({ ...answered, repos: [...answered.repos, pr('r3', 'a', 'b', 's3')] }, last)).toBe(true)
  })
})

describe('slugify', () => {
  it('lowercases, replaces runs and trims dashes', () => {
    expect(slugify('  My Cool App!! ')).toBe('my-cool-app')
    expect(slugify('a_b.c-d')).toBe('a_b.c-d')
  })
  it('falls back to project', () => {
    expect(slugify('')).toBe('project')
    expect(slugify('!!! ñ')).toBe('project')
  })
})

describe('parseProjects', () => {
  const parse = (raw: string | null) => parseProjects(raw, autopsyReportSchema, assessmentValidator)
  const good = (): Project => project({ repos: [pr('r1'), pr('r2', 'o', 'n', 's2')] })
  const store = (projects: unknown[], version: unknown = 1) => JSON.stringify({ version, projects })

  it('round-trips a project with a last answer', () => {
    const p = withLastAnswer(good(), assessment(), T1)
    expect(parse(serializeProjects([p]))).toEqual([p])
  })
  it('returns [] for every invalid top-level shape without throwing', () => {
    for (const raw of [null, '', 'not json', '[]', '"x"', '5', 'null', store([], 2), JSON.stringify({ version: 1, projects: {} })]) {
      expect(parse(raw)).toEqual([])
    }
  })
  it('drops invalid projects and keeps the rest in order', () => {
    const a = { ...good(), id: 'a' }
    const b = { ...good(), id: 'b' }
    const bad: unknown[] = [
      null,
      { ...good(), id: 'bad id!' },
      { ...good(), name: '' },
      { ...good(), name: ' padded ' },
      { ...good(), idea: '' },
      { ...good(), createdAt: 'yesterday' },
      { ...good(), updatedAt: 5 },
      { ...good(), repos: 'nope' },
    ]
    expect(parse(store([a, ...bad, b])).map((p) => p.id)).toEqual(['a', 'b'])
  })
  it('drops only invalid repos, repeated repo ids and repos past the limit', () => {
    const r1 = pr('r1')
    const broken = { ...pr('rx', 'o', 'n', 's9'), vitals: { nope: true } }
    const noSource = { ...pr('ry', 'o', 'n', 's8'), sourceId: undefined }
    const repeat = { ...pr('r1', 'o', 'n', 's7') }
    const many = Array.from({ length: 12 }, (_, i) => pr(`m${i}`, 'o', 'n', `s${i}`))
    const out = parse(store([{ ...good(), repos: [r1, broken, noSource, repeat, 5] }, { ...good(), id: 'big', repos: many }]))
    expect(out[0].repos.map((r) => r.id)).toEqual(['r1'])
    expect(out[0].name).toBe('Idea')
    expect(out[1].repos).toHaveLength(10)
  })
  it('keeps the first of a repeated project id and at most 10 projects', () => {
    const first = { ...good(), name: 'first' }
    expect(parse(store([first, { ...good(), name: 'second' }]))).toHaveLength(1)
    expect(parse(store([first, { ...good(), name: 'second' }]))[0].name).toBe('first')
    const twelve = Array.from({ length: 12 }, (_, i) => ({ ...good(), id: `p${i}` }))
    expect(parse(store(twelve))).toHaveLength(10)
  })
  it('drops only an invalid lastAnswer', () => {
    const answered = withLastAnswer(good(), assessment(), T1)
    for (const lastAnswer of [
      { ...answered.lastAnswer, assessment: { overall: 5 } },
      { ...answered.lastAnswer, answeredAt: 'x' },
      { ...answered.lastAnswer, repoIds: 'r1' },
      { ...answered.lastAnswer, idea: 7 },
      'junk',
    ]) {
      const out = parse(store([{ ...answered, lastAnswer }]))
      expect(out).toHaveLength(1)
      expect(out[0].lastAnswer).toBeUndefined()
      expect(out[0].repos).toHaveLength(2)
    }
  })
  it('never throws when a validator throws', () => {
    const throwing: ReportValidator<Assessment> = {
      safeParse() {
        throw new Error('boom')
      },
    }
    const answered = withLastAnswer(good(), assessment(), T1)
    const out = parseProjects(serializeProjects([answered]), autopsyReportSchema, throwing)
    expect(out[0].lastAnswer).toBeUndefined()
  })
})
