import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, MouseEvent, RefObject } from 'react'
import type { CryptEntry } from '../lib/crypt'
import { assessProject } from '../ai/provider'
import { classifyStatus } from '../lib/classifyStatus'
import { parseRepoUrl } from '../lib/parseRepoUrl'
import { statusLabel } from '../lib/statusLabel'
import {
  DISCLAIMER,
  IDEA_MAX,
  MAX_PROJECT_REPOS,
  MIN_ASK_REPOS,
  QUESTION_MAX,
  addRepo,
  buildProjectExportFiles,
  buildProjectPayload,
  canAddRepo,
  canAsk,
  canCreateProject,
  cleanIdea,
  cleanName,
  createProject,
  duplicateCounts,
  formatAssessment,
  isStale,
  labelRepos,
  offerableEntries,
  removeProject,
  removeRepo,
  slugify,
  sortProjects,
  updateProject,
  withLastAnswer,
} from '../lib/projects'
import type { Assessment, Project, ProjectPayload, ProjectRepo } from '../lib/projects'
import { buildZip } from '../lib/zip'
import { analyseForProject } from './analysis'
import type { AnalyseResult } from './analysis'
import { downloadTextFile } from './download'
import { newProjectId, newRepoId, readProjects, writeProjects } from './projectStorage'

interface ProjectsPanelProps {
  cryptEntries: CryptEntry[]
  ask?: (payload: ProjectPayload) => Promise<Assessment>
  analyse?: (owner: string, repo: string) => Promise<AnalyseResult>
  download?: (filename: string, content: string | Uint8Array, mime?: string) => void
  print?: () => void
  /** True while the header's "Add project" asks the panel to open the create form. */
  newProjectRequested?: boolean
  /** Called once the panel has taken the header request. */
  onNewProjectHandled?: () => void
  /** Show the panel's own "New project" button (off when the header provides one). */
  showNewButton?: boolean
  /** Lets the page move focus to the "Projects" heading when it is entered. */
  headingRef?: RefObject<HTMLHeadingElement | null>
}

const QUOTA_LINE = 'the spirits are resting for today; ask again tomorrow.'
const RIDDLES_LINE = 'the oracle answered in riddles; try a plainer idea or question.'
const GENERIC_LINE = 'the crypt did not answer; try again in a moment.'
const UNAVAILABLE_LINE = 'this browser will not keep projects; the app still works.'
const WRITE_FAILED_LINE = 'this browser will not keep this project; it is lost on reload.'
const FULL_PROJECTS_LINE = 'ten projects is the limit. delete one first.'
const FULL_REPOS_LINE = 'ten repos is the limit for one project.'
const EMPTY_CRYPT_LINE = 'or analyse a repo on the start screen and save it to your crypt.'
const STALE_LINE = 'stale: the idea or the repos changed since this answer.'
const INVALID_URL_LINE = 'that is not a GitHub repository URL.'
const AI_FAILED_LINE = 'added with instrument readings only; the spirits did not answer.'
const NETWORK_LINE = 'could not reach GitHub; try again in a moment.'

// 2025-01-01 00:00:00 as a DOS date and time; the archive stays deterministic.
const ZIP_DOS_DATE = ((2025 - 1980) << 9) | (1 << 5) | 1
const ZIP_DOS_TIME = 0

const PRINT_CLASS = 'printing-project'

function errorLine(err: unknown): string {
  if ((err as { quotaExhausted?: unknown } | null)?.quotaExhausted === true) return QUOTA_LINE
  if (err instanceof Error && err.message === 'the oracle answered in riddles') return RIDDLES_LINE
  return GENERIC_LINE
}

function badgeFor(r: ProjectRepo): { text: string; className: string } {
  const label = statusLabel(classifyStatus(r.vitals), r.vitals.monthsSinceLastPush)
  return { text: label, className: `status-badge status-${label.toLowerCase()}` }
}

type FormState = { mode: 'new' } | { mode: 'edit'; id: string } | null

export function ProjectsPanel({
  cryptEntries,
  ask,
  analyse,
  download,
  print,
  newProjectRequested = false,
  onNewProjectHandled,
  showNewButton = true,
  headingRef,
}: ProjectsPanelProps) {
  const [initial] = useState(readProjects)
  const [projects, setProjects] = useState<Project[]>(initial.projects)
  const [available] = useState(initial.available)
  const [writeFailed, setWriteFailed] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [ideaFormDraft, setIdeaFormDraft] = useState('')
  const [ideaDraft, setIdeaDraft] = useState('')
  const [question, setQuestion] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [urlDraft, setUrlDraft] = useState('')
  const [adding, setAdding] = useState<{ owner: string; repo: string } | null>(null)
  const [addLine, setAddLine] = useState<{ text: string; failure: boolean } | null>(null)
  // Header "Add project": taken once per request, while rendering (no effect needed).
  const [requestTaken, setRequestTaken] = useState(false)
  if (newProjectRequested && !requestTaken) {
    setRequestTaken(true)
    if (canCreateProject(projects.length)) {
      setForm({ mode: 'new' })
      setNameDraft('')
      setIdeaFormDraft('')
    }
  } else if (!newProjectRequested && requestTaken) {
    setRequestTaken(false)
  }
  const sectionRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!requestTaken) return
    onNewProjectHandled?.()
    sectionRef.current?.scrollIntoView?.({ block: 'start' })
    sectionRef.current?.querySelector<HTMLInputElement>('input')?.focus()
  }, [requestTaken, onNewProjectHandled])
  const projectsRef = useRef<Project[]>(initial.projects)
  // Increments on every ask, every change and on unmount; a response with an old id is dropped.
  const requestRef = useRef(0)
  // Separate id for adds: typing in the idea or question must not cancel an add.
  // Increments only on open, close, delete and unmount.
  const addRef = useRef(0)

  useEffect(() => {
    const request = requestRef
    const addRequest = addRef
    return () => {
      request.current++
      addRequest.current++
    }
  }, [])

  function commit(next: Project[]) {
    projectsRef.current = next
    setProjects(next)
    setWriteFailed(!writeProjects(next))
  }

  function invalidate() {
    requestRef.current++
    setRunning(false)
    setError(null)
  }

  function resetAdd() {
    addRef.current++
    setAdding(null)
    setAddLine(null)
    setUrlDraft('')
  }

  const open = projects.find((p) => p.id === openId) ?? null

  function handleOpen(project: Project) {
    invalidate()
    resetAdd()
    setOpenId(project.id)
    setForm(null)
    setIdeaDraft(project.idea)
    setQuestion('')
  }

  function handleClose() {
    invalidate()
    resetAdd()
    setOpenId(null)
    setForm(null)
  }

  function handleDelete(id: string) {
    invalidate()
    resetAdd()
    if (openId === id) {
      setOpenId(null)
      setForm(null)
    }
    commit(removeProject(projectsRef.current, id))
  }

  function startNew() {
    setNameDraft('')
    setIdeaFormDraft('')
    setForm({ mode: 'new' })
  }

  function startEdit(project: Project) {
    setNameDraft(project.name)
    setForm({ mode: 'edit', id: project.id })
  }

  const formValid =
    cleanName(nameDraft) !== '' && (form?.mode === 'edit' || cleanIdea(ideaFormDraft) !== '')

  function handleSubmit(ev: FormEvent) {
    ev.preventDefault()
    if (!form || !formValid) return
    const now = new Date().toISOString()
    if (form.mode === 'new') {
      const result = createProject(projectsRef.current, nameDraft, ideaFormDraft, newProjectId(), now)
      if (!result.ok) return
      commit(result.projects)
    } else {
      const current = projectsRef.current.find((p) => p.id === form.id)
      if (!current) return
      const result = updateProject(projectsRef.current, form.id, nameDraft, current.idea, now)
      if (!result.ok) return
      commit(result.projects)
    }
    setForm(null)
  }

  function handleIdea(project: Project, value: string) {
    invalidate()
    setIdeaDraft(value)
    const cleaned = cleanIdea(value)
    if (cleaned === '' || cleaned === project.idea) return
    const result = updateProject(
      projectsRef.current,
      project.id,
      project.name,
      value,
      new Date().toISOString(),
    )
    if (result.ok) commit(result.projects)
  }

  function handleQuestion(value: string) {
    invalidate()
    setQuestion(value)
  }

  function handleAdd(ev: ChangeEvent<HTMLInputElement>) {
    const project = open
    const entry = cryptEntries.find((e) => `${e.id}|${e.savedAt}` === ev.currentTarget.dataset.entry)
    if (!project || !entry) return
    const result = addRepo(project, entry, newRepoId(), new Date().toISOString())
    if (!result.ok) return
    invalidate()
    commit(projects.map((p) => (p.id === project.id ? result.project : p)))
  }

  function handleRemove(ev: MouseEvent<HTMLButtonElement>) {
    const project = open
    const repoId = ev.currentTarget.dataset.repo
    if (!project || !repoId) return
    const now = new Date().toISOString()
    invalidate()
    commit(projects.map((p) => (p.id === project.id ? removeRepo(p, repoId, now) : p)))
  }

  async function handleAddUrl(ev: FormEvent, project: Project) {
    ev.preventDefault()
    if (adding || !canAddRepo(project.repos.length)) return
    const parsed = parseRepoUrl(urlDraft)
    if (!parsed) {
      setAddLine({ text: INVALID_URL_LINE, failure: true })
      return
    }
    setAddLine(null)
    setAdding(parsed)
    const id = ++addRef.current
    let result: AnalyseResult
    try {
      result = await (analyse ?? analyseForProject)(parsed.owner, parsed.repo)
    } catch {
      result = { ok: false, reason: 'network', line: NETWORK_LINE }
    }
    if (addRef.current !== id) return
    setAdding(null)
    const latest = projectsRef.current.find((p) => p.id === project.id)
    if (!latest) return
    if (!result.ok) {
      setAddLine({ text: result.line, failure: true })
      return
    }
    const added = addRepo(latest, result.entry, newRepoId(), new Date().toISOString())
    if (!added.ok) {
      setAddLine(added.reason === 'full' ? { text: FULL_REPOS_LINE, failure: false } : null)
      return
    }
    invalidate()
    commit(projectsRef.current.map((p) => (p.id === latest.id ? added.project : p)))
    setUrlDraft('')
    setAddLine(result.aiFailed ? { text: AI_FAILED_LINE, failure: false } : null)
  }

  async function handleAsk(project: Project) {
    if (running || !canAsk({ ...project, idea: ideaDraft })) return
    const id = ++requestRef.current
    setRunning(true)
    setError(null)
    try {
      const assessment = await (ask ?? assessProject)(buildProjectPayload(project, question))
      if (requestRef.current !== id) return
      const latest = projectsRef.current.find((p) => p.id === project.id)
      if (!latest) return
      const answered = withLastAnswer(latest, assessment, new Date().toISOString())
      commit(projectsRef.current.map((p) => (p.id === answered.id ? answered : p)))
      setRunning(false)
    } catch (err) {
      if (requestRef.current !== id) return
      setError(errorLine(err))
      setRunning(false)
    }
  }

  function handleDownload(project: Project) {
    const answer = project.lastAnswer ? formatAssessment(project.lastAnswer.assessment) : null
    const bytes = buildZip(buildProjectExportFiles(project, answer), ZIP_DOS_DATE, ZIP_DOS_TIME)
    ;(download ?? downloadTextFile)(`exhume-project-${slugify(project.name)}.zip`, bytes, 'application/zip')
  }

  function handlePrint() {
    const clear = () => {
      document.body.classList.remove(PRINT_CLASS)
      window.removeEventListener('afterprint', clear)
    }
    document.body.classList.add(PRINT_CLASS)
    window.addEventListener('afterprint', clear)
    try {
      ;(print ?? (() => window.print()))()
    } finally {
      clear()
    }
  }

  const sorted = sortProjects(projects)
  const storageLine = !available ? UNAVAILABLE_LINE : writeFailed ? WRITE_FAILED_LINE : null

  function answerChip(p: Project): string {
    if (!p.lastAnswer) return 'no answer yet'
    return isStale(p, p.lastAnswer) ? 'stale' : `answered ${p.lastAnswer.answeredAt.slice(0, 10)}`
  }

  function renderForm() {
    const editing = form?.mode === 'edit'
    return (
      <form onSubmit={handleSubmit} className="project-form">
        <label htmlFor="project-name">Name</label>
        <input
          id="project-name"
          type="text"
          value={nameDraft}
          maxLength={60}
          onChange={(ev) => setNameDraft(ev.target.value)}
        />
        {!editing && (
          <>
            <label htmlFor="project-idea-form">Idea</label>
            <textarea
              id="project-idea-form"
              value={ideaFormDraft}
              maxLength={IDEA_MAX}
              onChange={(ev) => setIdeaFormDraft(ev.target.value)}
            />
          </>
        )}
        <button type="submit" disabled={!formValid}>
          Save project
        </button>
        <button type="button" className="secondary" onClick={() => setForm(null)}>
          Cancel
        </button>
      </form>
    )
  }

  function renderOpen(project: Project) {
    const labels = labelRepos(project.repos)
    const dups = duplicateCounts(project.repos)
    const dupLines: string[] = []
    const seen = new Set<string>()
    project.repos.forEach((r, i) => {
      const key = `${r.owner}/${r.repo}`.toLowerCase()
      const n = dups.get(key)
      if (n === undefined || seen.has(key)) return
      seen.add(key)
      dupLines.push(`${labels[i]} appears ${n} times in this project.`)
    })
    const offered = offerableEntries(project, cryptEntries)
    const full = !canAddRepo(project.repos.length)
    const hasRepos = project.repos.length >= MIN_ASK_REPOS
    const hasIdea = cleanIdea(ideaDraft) !== ''
    const askable = canAsk({ ...project, idea: ideaDraft })
    const last = project.lastAnswer
    const stale = last ? isStale(project, last) : false

    return (
      <div className="project-open print-project">
        <div className="project-open-header">
          <h3>{project.name}</h3>
          <div className="project-actions no-print">
            <button type="button" className="secondary" onClick={() => startEdit(project)}>
              Edit
            </button>
            <button type="button" className="secondary" onClick={handleClose}>
              Close
            </button>
          </div>
        </div>
        {form?.mode === 'edit' && form.id === project.id && renderForm()}

        <section className="project-step" aria-labelledby="step-repos">
          <h4 id="step-repos">{`1. Repos (${project.repos.length} of ${MAX_PROJECT_REPOS})`}</h4>
          <ul className="project-repos">
            {project.repos.map((r, i) => {
              const badge = badgeFor(r)
              return (
                <li key={r.id}>
                  <span className="member-label">{labels[i]}</span>
                  <span className={badge.className}>{badge.text}</span>
                  <span className="member-date">{`saved ${r.savedAt.slice(0, 10)}`}</span>
                  {dups.has(`${r.owner}/${r.repo}`.toLowerCase()) && (
                    <span className="project-tag">duplicate</span>
                  )}
                  <button
                    type="button"
                    className="secondary no-print"
                    aria-label={`Remove ${labels[i]} from project`}
                    data-repo={r.id}
                    onClick={handleRemove}
                  >
                    Remove
                  </button>
                </li>
              )
            })}
          </ul>
          {dupLines.map((line) => (
            <p key={line} className="project-note">
              {line}
            </p>
          ))}
          <form className="add-repo-row no-print" onSubmit={(ev) => void handleAddUrl(ev, project)}>
            <label htmlFor="project-url">GitHub repo URL</label>
            <input
              id="project-url"
              type="text"
              value={urlDraft}
              onChange={(ev) => setUrlDraft(ev.target.value)}
            />
            <button type="submit" disabled={adding !== null || full}>
              Add repo
            </button>
          </form>
          {adding && <p className="project-progress">{`exhuming ${adding.owner}/${adding.repo}…`}</p>}
          {addLine && (
            <p className={addLine.failure ? 'project-error' : 'project-note'}>{addLine.text}</p>
          )}
          {full && <p className="project-note">{FULL_REPOS_LINE}</p>}
          {offered.length > 0 && (
            <fieldset className="no-print">
              <legend>Add repos from your crypt</legend>
              {offered.map((e) => (
                <label key={`${e.id}|${e.savedAt}`}>
                  <input
                    type="checkbox"
                    checked={false}
                    disabled={full}
                    data-entry={`${e.id}|${e.savedAt}`}
                    onChange={handleAdd}
                  />
                  {`${e.owner}/${e.repo} · saved ${e.savedAt.slice(0, 10)}`}
                </label>
              ))}
            </fieldset>
          )}
          {cryptEntries.length === 0 && <p className="project-note">{EMPTY_CRYPT_LINE}</p>}
        </section>

        <section className="project-step" aria-labelledby="step-idea">
          <h4 id="step-idea">2. Your idea</h4>
          <div className="step-line">
            <label htmlFor="project-idea">Your idea</label>
            <span className="project-count">{`${ideaDraft.length}/${IDEA_MAX}`}</span>
          </div>
          <textarea
            id="project-idea"
            value={ideaDraft}
            maxLength={IDEA_MAX}
            onChange={(ev) => handleIdea(project, ev.target.value)}
          />
        </section>

        <section className="project-step no-print" aria-labelledby="step-ask">
          <h4 id="step-ask">3. Ask the crypt</h4>
          <div className="step-line">
            <label htmlFor="project-question">Your question (optional)</label>
            <span className="project-count">{`${question.length}/${QUESTION_MAX}`}</span>
          </div>
          <textarea
            id="project-question"
            value={question}
            maxLength={QUESTION_MAX}
            onChange={(ev) => handleQuestion(ev.target.value)}
          />
          <ul className="checklist">
            <li className={hasRepos ? 'ok' : 'missing'}>
              {`${hasRepos ? '✓' : '✗'} two or more repos`}
            </li>
            <li className={hasIdea ? 'ok' : 'missing'}>{`${hasIdea ? '✓' : '✗'} an idea`}</li>
          </ul>
          <button
            type="button"
            className={askable ? undefined : 'ask-disabled'}
            disabled={running || !askable}
            onClick={() => void handleAsk(project)}
          >
            Ask the crypt about this project
          </button>
          <div aria-live="polite">
            {running && <p className="project-thinking">the crypt is thinking…</p>}
            {error && <p className="project-error">{error}</p>}
          </div>
        </section>

        <section className="project-step" aria-labelledby="step-answer">
          <h4 id="step-answer">4. Answer</h4>
          {last ? (
            <div className="project-answer-block">
              {stale && <p className="project-stale">{STALE_LINE}</p>}
              <p className="project-note">{`answered ${last.answeredAt.slice(0, 10)}`}</p>
              <pre className="project-answer">{formatAssessment(last.assessment).join('\n')}</pre>
              <p className="project-disclaimer">{DISCLAIMER}</p>
            </div>
          ) : (
            <p className="project-note">no answer yet.</p>
          )}
        </section>

        {project.repos.length > 0 && (
          <div className="project-export no-print" role="group" aria-labelledby="take-label">
            <p id="take-label" className="project-note">
              Take it with you
            </p>
            <div className="project-actions">
              <button type="button" className="secondary" onClick={() => handleDownload(project)}>
                Download project (.zip)
              </button>
              <button type="button" className="secondary" onClick={handlePrint}>
                Save as PDF
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <section className="projects" aria-labelledby="projects-title" ref={sectionRef}>
      <div className="projects-header">
        <h2 id="projects-title" ref={headingRef} tabIndex={-1}>
          Projects
        </h2>
        {showNewButton && (
          <button type="button" disabled={!canCreateProject(projects.length)} onClick={startNew}>
            New project
          </button>
        )}
      </div>
      {storageLine && <p className="project-error">{storageLine}</p>}
      {!canCreateProject(projects.length) && <p className="project-note">{FULL_PROJECTS_LINE}</p>}
      {form?.mode === 'new' && renderForm()}
      {sorted.length > 0 && (
        <ul className="project-list">
          {sorted.map((p) => (
            <li key={p.id} className="project-card">
              <span className="project-name">{p.name}</span>
              <span className="project-preview">{p.idea}</span>
              <span className="project-chips">
                <span className="chip">{`${p.repos.length} of ${MAX_PROJECT_REPOS} repos`}</span>
                <span className="chip chip-status">{answerChip(p)}</span>
              </span>
              <span className="project-card-actions">
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Open project ${p.name}`}
                  onClick={() => handleOpen(p)}
                >
                  Open
                </button>
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Delete project ${p.name}`}
                  onClick={() => handleDelete(p.id)}
                >
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && renderOpen(open)}
    </section>
  )
}
