/**
 * Pure functions for crypt projects (named groups of repo snapshots around one idea).
 * No I/O, no clock reads, no randomness. Ids and timestamps are passed in by the caller.
 * Imports nothing from src/ui, src/github or src/ai.
 */
import type { CaseReport, ReportValidator } from './caseFile'
import { parseCrypt } from './crypt'
import type { CryptEntry } from './crypt'
import { buildForkSummary } from './forks'
import type { ForkSummary } from './forks'
import type { ZipFile } from './zip'

export const PROJECTS_KEY = 'exhume.projects.v1'
export const MAX_PROJECTS = 10
export const MAX_PROJECT_REPOS = 10
export const MIN_ASK_REPOS = 2
export const NAME_MAX = 60
export const IDEA_MAX = 1000
export const QUESTION_MAX = 300
export const DEFAULT_QUESTION = 'Can I start developing this idea with these repos now?'
export const DISCLAIMER = 'the crypt reasons only from what you saved; verify before you build.'

export type Readiness = 'start-now' | 'start-with-caution' | 'not-yet'
export type RepoVerdict = 'use' | 'watch' | 'skip'

export interface ProjectRepo {
  id: string
  sourceId: string
  owner: string
  repo: string
  savedAt: string
  addedAt: string
  note: string
  vitals: CryptEntry['vitals']
  forks: CryptEntry['forks']
  report: CryptEntry['report']
}

export interface AssessmentRepoItem {
  repo: string // Repo_Label, exactly as in the Assessment
  verdict: RepoVerdict
  alreadyExists: string
  fitsIdea: string
  doesNotFit: string
}

export interface Assessment {
  readiness: Readiness
  readinessReason: string
  firstSteps: string[]
  repos: AssessmentRepoItem[]
  missing: string[]
  checkOut: string[]
  beforeYouDecide: string[]
  overall: string
}

export interface LastAnswer {
  assessment: Assessment
  answeredAt: string
  repoIds: string[]
  idea: string
}

export interface Project {
  id: string
  name: string
  idea: string
  createdAt: string
  updatedAt: string
  repos: ProjectRepo[]
  lastAnswer?: LastAnswer
}

export interface ProjectRepoPayload {
  repo: string // Repo_Label
  savedAt: string
  vitals: CryptEntry['vitals']
  forks: ForkSummary
  report: {
    causeOfDeath: string
    severity: string
    steps: Array<{ order: number; action: string; rationale: string }>
  }
  note: string
}

export interface ProjectPayload {
  idea: string
  question: string
  repos: ProjectRepoPayload[]
}

type ReportCheck = ReportValidator<Omit<CaseReport, 'generatedAt'>>

// ---------------------------------------------------------------------------
// Text cleaning
// ---------------------------------------------------------------------------

// eslint-disable-next-line no-control-regex
const CONTROL_ALL = /[\u0000-\u001F\u007F-\u009F]/g
// Every control character except \n (U+000A).
// eslint-disable-next-line no-control-regex
const CONTROL_NO_NEWLINE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g

function cut(text: string, max: number): string {
  if (text.length <= max) return text
  let out = text.slice(0, max)
  const last = out.charCodeAt(out.length - 1)
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1)
  return out
}

function cleanLine(raw: string, max: number): string {
  const text = String(raw)
    .replace(/\s+/g, ' ')
    .replace(CONTROL_ALL, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cut(text, max).trim()
}

export function cleanName(raw: string): string {
  return cleanLine(raw, NAME_MAX)
}

export function cleanIdea(raw: string): string {
  const text = String(raw).replace(CONTROL_NO_NEWLINE, '').trim()
  return cut(text, IDEA_MAX).trim()
}

export function cleanQuestion(raw: string): string {
  return cleanLine(raw, QUESTION_MAX)
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

// ---------------------------------------------------------------------------
// Project lifecycle
// ---------------------------------------------------------------------------

export function canCreateProject(projectCount: number): boolean {
  return projectCount < MAX_PROJECTS
}

export function createProject(
  projects: Project[],
  name: string,
  idea: string,
  id: string,
  now: string,
): { ok: true; projects: Project[] } | { ok: false; reason: 'invalid' | 'full' } {
  const cleanedName = cleanName(name)
  const cleanedIdea = cleanIdea(idea)
  if (cleanedName === '' || cleanedIdea === '') return { ok: false, reason: 'invalid' }
  if (!canCreateProject(projects.length)) return { ok: false, reason: 'full' }
  const project: Project = {
    id,
    name: cleanedName,
    idea: cleanedIdea,
    createdAt: now,
    updatedAt: now,
    repos: [],
  }
  return { ok: true, projects: [...projects, project] }
}

export function updateProject(
  projects: Project[],
  id: string,
  name: string,
  idea: string,
  now: string,
): { ok: true; projects: Project[] } | { ok: false; reason: 'invalid' | 'not-found' } {
  const cleanedName = cleanName(name)
  const cleanedIdea = cleanIdea(idea)
  if (cleanedName === '' || cleanedIdea === '') return { ok: false, reason: 'invalid' }
  if (!projects.some((p) => p.id === id)) return { ok: false, reason: 'not-found' }
  return {
    ok: true,
    projects: projects.map((p) =>
      p.id === id ? { ...p, name: cleanedName, idea: cleanedIdea, updatedAt: now } : p,
    ),
  }
}

export function removeProject(projects: Project[], id: string): Project[] {
  return projects.filter((p) => p.id !== id)
}

export function sortProjects(projects: Project[]): Project[] {
  return [...projects].sort((a, b) => {
    const diff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    if (diff !== 0 && !Number.isNaN(diff)) return diff
    if (a.id < b.id) return -1
    if (a.id > b.id) return 1
    return 0
  })
}

// ---------------------------------------------------------------------------
// Repo snapshots
// ---------------------------------------------------------------------------

export function canAddRepo(repoCount: number): boolean {
  return repoCount < MAX_PROJECT_REPOS
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function addRepo(
  project: Project,
  entry: CryptEntry,
  repoId: string,
  now: string,
): { ok: true; project: Project } | { ok: false; reason: 'full' | 'duplicate' } {
  if (project.repos.some((r) => r.sourceId === entry.id && r.savedAt === entry.savedAt)) {
    return { ok: false, reason: 'duplicate' }
  }
  if (!canAddRepo(project.repos.length)) return { ok: false, reason: 'full' }
  const snapshot: ProjectRepo = {
    id: repoId,
    sourceId: entry.id,
    owner: entry.owner,
    repo: entry.repo,
    savedAt: entry.savedAt,
    addedAt: now,
    note: entry.note,
    vitals: clone(entry.vitals),
    forks: clone(entry.forks),
    report: clone(entry.report),
  }
  return { ok: true, project: { ...project, repos: [...project.repos, snapshot], updatedAt: now } }
}

/** Removes one snapshot. When `now` is given, `updatedAt` is set to it. */
export function removeRepo(project: Project, repoId: string, now?: string): Project {
  const next: Project = { ...project, repos: project.repos.filter((r) => r.id !== repoId) }
  if (now !== undefined) next.updatedAt = now
  return next
}

export function offerableEntries(project: Project, entries: CryptEntry[]): CryptEntry[] {
  return entries.filter(
    (e) => !project.repos.some((r) => r.sourceId === e.id && r.savedAt === e.savedAt),
  )
}

function repoKey(r: { owner: string; repo: string }): string {
  return `${r.owner}/${r.repo}`.toLowerCase()
}

/** Key: lowercased owner/repo. Only repos that appear more than once are present. */
export function duplicateCounts(repos: ProjectRepo[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const r of repos) counts.set(repoKey(r), (counts.get(repoKey(r)) ?? 0) + 1)
  for (const [key, n] of [...counts]) if (n < 2) counts.delete(key)
  return counts
}

/** One unique Repo_Label per repo, same order as `repos`. */
export function labelRepos(repos: ProjectRepo[]): string[] {
  const seen = new Map<string, number>()
  return repos.map((r) => {
    const key = repoKey(r)
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    const base = `${r.owner}/${r.repo}`
    return n === 1 ? base : `${base} (${n})`
  })
}

// ---------------------------------------------------------------------------
// Ask gate, payload, matching, formatting
// ---------------------------------------------------------------------------

export function canAsk(project: Project): boolean {
  return project.repos.length >= MIN_ASK_REPOS && cleanIdea(project.idea) !== ''
}

export function buildProjectPayload(project: Project, question: string): ProjectPayload {
  const labels = labelRepos(project.repos)
  const cleanedQuestion = cleanQuestion(question)
  return {
    idea: cleanIdea(project.idea),
    question: cleanedQuestion === '' ? DEFAULT_QUESTION : cleanedQuestion,
    repos: project.repos.map((r, i) => ({
      repo: labels[i],
      savedAt: r.savedAt,
      vitals: {
        lastPushDate: r.vitals.lastPushDate,
        archived: r.vitals.archived,
        openIssueCount: r.vitals.openIssueCount,
        starCount: r.vitals.starCount,
        monthsSinceLastPush: r.vitals.monthsSinceLastPush,
      },
      forks: buildForkSummary(r.forks, new Date(r.savedAt)),
      report: {
        causeOfDeath: r.report.causeOfDeath,
        severity: r.report.severity,
        steps: r.report.steps.map((s) => ({
          order: s.order,
          action: s.action,
          rationale: s.rationale,
        })),
      },
      note: r.note,
    })),
  }
}

function copyAssessment(a: Assessment, repos: AssessmentRepoItem[]): Assessment {
  return {
    readiness: a.readiness,
    readinessReason: a.readinessReason,
    firstSteps: [...a.firstSteps],
    repos,
    missing: [...a.missing],
    checkOut: [...a.checkOut],
    beforeYouDecide: [...a.beforeYouDecide],
    overall: a.overall,
  }
}

/** Succeeds only when the reply names each label exactly once (case-insensitive). */
export function matchProjectReply(reply: Assessment, labels: string[]): { ok: true; assessment: Assessment } | { ok: false } {
  if (reply.repos.length !== labels.length) return { ok: false }
  const byName = new Map<string, AssessmentRepoItem>()
  for (const item of reply.repos) {
    const key = item.repo.toLowerCase()
    if (byName.has(key)) return { ok: false }
    byName.set(key, item)
  }
  const items: AssessmentRepoItem[] = []
  const used = new Set<string>()
  for (const label of labels) {
    const key = label.toLowerCase()
    const item = byName.get(key)
    if (!item || used.has(key)) return { ok: false }
    used.add(key)
    items.push({ ...item, repo: label })
  }
  return { ok: true, assessment: copyAssessment(reply, items) }
}

export function hasLinkLikeCheckOut(checkOut: string[]): boolean {
  return checkOut.some((item) => /https?:\/\/|www\./i.test(item))
}

function section(title: string, items: string[], numbered: boolean): string[] {
  const lines = [title]
  if (items.length === 0) {
    lines.push('  nothing flagged.')
  } else {
    items.forEach((item, i) => {
      lines.push(numbered ? `  ${i + 1}. ${oneLine(item)}` : `  - ${oneLine(item)}`)
    })
  }
  return lines
}

export function formatAssessment(assessment: Assessment): string[] {
  const readiness = assessment.readiness.replace(/-/g, ' ').toUpperCase()
  const groups: string[][] = []
  groups.push([
    `can you start: ${readiness}`,
    `why: ${oneLine(assessment.readinessReason)}`,
  ])
  groups.push(section('first steps:', assessment.firstSteps, true))
  if (assessment.repos.length > 0) {
    const repoLines: string[] = []
    for (const item of assessment.repos) {
      repoLines.push(`${oneLine(item.repo)}: ${item.verdict.toUpperCase()}`)
      repoLines.push(`  already exists: ${oneLine(item.alreadyExists)}`)
      repoLines.push(`  fits your idea: ${oneLine(item.fitsIdea)}`)
      repoLines.push(`  does not fit: ${oneLine(item.doesNotFit)}`)
    }
    groups.push(repoLines)
  }
  groups.push([
    ...section('missing:', assessment.missing, false),
    ...section('check out (search ideas, not links):', assessment.checkOut, false),
    ...section('before you decide:', assessment.beforeYouDecide, false),
  ])
  groups.push([`overall: ${oneLine(assessment.overall)}`])

  const lines: string[] = []
  groups.forEach((group, i) => {
    if (i > 0) lines.push('')
    lines.push(...group)
  })
  return lines
}

// ---------------------------------------------------------------------------
// Last answer, slug
// ---------------------------------------------------------------------------

export function withLastAnswer(project: Project, assessment: Assessment, answeredAt: string): Project {
  return {
    ...project,
    lastAnswer: {
      assessment: copyAssessment(assessment, assessment.repos.map((r) => ({ ...r }))),
      answeredAt,
      repoIds: project.repos.map((r) => r.id),
      idea: project.idea,
    },
  }
}

export function isStale(project: Project, lastAnswer: LastAnswer): boolean {
  if (lastAnswer.idea.trim() !== project.idea.trim()) return true
  const current = new Set(project.repos.map((r) => r.id))
  const answered = new Set(lastAnswer.repoIds)
  if (current.size !== answered.size) return true
  for (const id of current) if (!answered.has(id)) return true
  return false
}

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug === '' ? 'project' : slug
}

// ---------------------------------------------------------------------------
// Export file list (zipped by src/lib/zip.ts)
// ---------------------------------------------------------------------------

export const NO_ANSWER_LINE = 'no answer has been recorded for this project yet.'

function safeSegment(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9._-]/g, '-')
}

function repoSummary(r: ProjectRepo, label: string): string {
  const lines = [
    label,
    `saved: ${r.savedAt.slice(0, 10)}`,
    '',
    'vitals:',
    `  last push: ${r.vitals.lastPushDate}`,
    `  months since last push: ${r.vitals.monthsSinceLastPush}`,
    `  archived: ${r.vitals.archived ? 'yes' : 'no'}`,
    `  open issues: ${r.vitals.openIssueCount}`,
    `  stars: ${r.vitals.starCount}`,
    '',
    `cause of death: ${oneLine(r.report.causeOfDeath)}`,
    `severity: ${r.report.severity}`,
    '',
    'steps:',
  ]
  for (const s of r.report.steps) {
    lines.push(`  ${s.order}. ${oneLine(s.action)}`)
    lines.push(`     ${oneLine(s.rationale)}`)
  }
  lines.push('', `note: ${r.note === '' ? '(none)' : r.note}`)
  return lines.join('\n')
}

/** `formattedAnswer` is null when the project has no Last_Answer. */
export function buildProjectExportFiles(
  project: Project,
  formattedAnswer: string[] | null,
): ZipFile[] {
  const answer =
    formattedAnswer === null ? NO_ANSWER_LINE : [...formattedAnswer, '', DISCLAIMER].join('\n')
  const labels = labelRepos(project.repos)
  const files: ZipFile[] = [
    { path: 'project.json', content: JSON.stringify(project) },
    { path: 'answer.txt', content: answer },
  ]
  project.repos.forEach((r, i) => {
    const nn = String(i + 1).padStart(2, '0')
    files.push({
      path: `repos/${nn}-${safeSegment(`${r.owner}-${r.repo}`)}.txt`,
      content: repoSummary(r, labels[i]),
    })
  })
  return files
}

// ---------------------------------------------------------------------------
// Project_Store round trip
// ---------------------------------------------------------------------------

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/
const ISO_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/

type Rec = Record<string, unknown>

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isIso(v: unknown): v is string {
  return typeof v === 'string' && ISO_PATTERN.test(v) && !Number.isNaN(Date.parse(v))
}

function isId(v: unknown): v is string {
  return typeof v === 'string' && ID_PATTERN.test(v)
}

function isStringList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((s) => typeof s === 'string')
}

/** Reuses the crypt's own entry validation by parsing the snapshot as a one-entry crypt. */
function parseRepo(raw: unknown, validateReport: ReportCheck): ProjectRepo | null {
  if (!isRec(raw)) return null
  if (!isId(raw.id) || !isId(raw.sourceId) || !isIso(raw.addedAt)) return null
  const candidate = {
    id: raw.sourceId,
    owner: raw.owner,
    repo: raw.repo,
    savedAt: raw.savedAt,
    note: raw.note,
    vitals: raw.vitals,
    forks: raw.forks,
    report: raw.report,
  }
  const [entry] = parseCrypt(JSON.stringify({ version: 1, entries: [candidate] }), validateReport)
  if (!entry) return null
  return {
    id: raw.id,
    sourceId: raw.sourceId,
    owner: entry.owner,
    repo: entry.repo,
    savedAt: entry.savedAt,
    addedAt: raw.addedAt,
    note: entry.note,
    vitals: entry.vitals,
    forks: entry.forks,
    report: entry.report,
  }
}

function parseLastAnswer(raw: unknown, validateAssessment: ReportValidator<Assessment>): LastAnswer | null {
  if (!isRec(raw)) return null
  if (!isIso(raw.answeredAt) || !isStringList(raw.repoIds)) return null
  if (typeof raw.idea !== 'string' || raw.idea.length > IDEA_MAX) return null
  const parsed = validateAssessment.safeParse(raw.assessment)
  if (!parsed.success) return null
  const a = parsed.data
  return {
    assessment: copyAssessment(
      a,
      a.repos.map((r) => ({
        repo: r.repo,
        verdict: r.verdict,
        alreadyExists: r.alreadyExists,
        fitsIdea: r.fitsIdea,
        doesNotFit: r.doesNotFit,
      })),
    ),
    answeredAt: raw.answeredAt,
    repoIds: [...raw.repoIds],
    idea: raw.idea,
  }
}

function parseProject(
  raw: unknown,
  validateReport: ReportCheck,
  validateAssessment: ReportValidator<Assessment>,
): Project | null {
  if (!isRec(raw)) return null
  const { id, name, idea, createdAt, updatedAt } = raw
  if (!isId(id)) return null
  if (typeof name !== 'string' || name === '' || cleanName(name) !== name) return null
  if (typeof idea !== 'string' || idea === '' || cleanIdea(idea) !== idea) return null
  if (!isIso(createdAt) || !isIso(updatedAt)) return null
  if (!Array.isArray(raw.repos)) return null

  const repos: ProjectRepo[] = []
  const seen = new Set<string>()
  for (const item of raw.repos as unknown[]) {
    if (repos.length >= MAX_PROJECT_REPOS) break
    try {
      const repo = parseRepo(item, validateReport)
      if (!repo || seen.has(repo.id)) continue
      seen.add(repo.id)
      repos.push(repo)
    } catch {
      // drop this repo only
    }
  }

  const project: Project = { id, name, idea, createdAt, updatedAt, repos }
  if (raw.lastAnswer !== undefined) {
    try {
      const last = parseLastAnswer(raw.lastAnswer, validateAssessment)
      if (last) project.lastAnswer = last
    } catch {
      // drop the last answer only
    }
  }
  return project
}

export function serializeProjects(projects: Project[]): string {
  return JSON.stringify({ version: 1, projects })
}

/**
 * Reads the stored JSON. Never throws; anything unreadable gives an empty list or drops
 * only the invalid part. Both validators are injected so this module stays free of src/ai.
 */
export function parseProjects(
  raw: string | null,
  validateReport: ReportCheck,
  validateAssessment: ReportValidator<Assessment>,
): Project[] {
  try {
    if (typeof raw !== 'string') return []
    const data: unknown = JSON.parse(raw)
    if (!isRec(data) || data.version !== 1 || !Array.isArray(data.projects)) return []
    const seen = new Set<string>()
    const out: Project[] = []
    for (const item of data.projects as unknown[]) {
      if (out.length >= MAX_PROJECTS) break
      try {
        const project = parseProject(item, validateReport, validateAssessment)
        if (!project || seen.has(project.id)) continue
        seen.add(project.id)
        out.push(project)
      } catch {
        // drop this project only
      }
    }
    return out
  } catch {
    return []
  }
}
