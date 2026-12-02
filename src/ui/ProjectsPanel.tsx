import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, MouseEvent } from 'react'
import type { CryptEntry } from '../lib/crypt'
import { assessProject } from '../ai/provider'
import {
  DISCLAIMER,
  IDEA_MAX,
  MAX_PROJECT_REPOS,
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
import type { Assessment, Project, ProjectPayload } from '../lib/projects'
import { buildZip } from '../lib/zip'
import { downloadTextFile } from './download'
import { newProjectId, newRepoId, readProjects, writeProjects } from './projectStorage'

interface ProjectsPanelProps {
  cryptEntries: CryptEntry[]
  ask?: (payload: ProjectPayload) => Promise<Assessment>
  download?: (filename: string, content: string | Uint8Array, mime?: string) => void
  print?: () => void
}

const QUOTA_LINE = 'the spirits are resting for today; ask again tomorrow.'
const RIDDLES_LINE = 'the oracle answered in riddles; try a plainer idea or question.'
const GENERIC_LINE = 'the crypt did not answer; try again in a moment.'
const UNAVAILABLE_LINE = 'this browser will not keep projects; the app still works.'
const WRITE_FAILED_LINE = 'this browser will not keep this project; it is lost on reload.'
const FULL_PROJECTS_LINE = 'ten projects is the limit. delete one first.'
const FULL_REPOS_LINE = 'ten repos is the limit for one project.'
const EMPTY_OFFER_LINE = 'save more reports to your crypt to add them here.'
const ASK_GATE_LINE = 'add at least two repos and describe your idea.'
const STALE_LINE = 'stale: the idea or the repos changed since this answer.'

// 2025-01-01 00:00:00 as a DOS date and time; the archive stays deterministic.
const ZIP_DOS_DATE = ((2025 - 1980) << 9) | (1 << 5) | 1
const ZIP_DOS_TIME = 0

const PRINT_CLASS = 'printing-project'

function errorLine(err: unknown): string {
  if ((err as { quotaExhausted?: unknown } | null)?.quotaExhausted === true) return QUOTA_LINE
  if (err instanceof Error && err.message === 'the oracle answered in riddles') return RIDDLES_LINE
  return GENERIC_LINE
}

type FormState = { mode: 'new' } | { mode: 'edit'; id: string } | null

export function ProjectsPanel({ cryptEntries, ask, download, print }: ProjectsPanelProps) {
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
  const projectsRef = useRef<Project[]>(initial.projects)
  // Increments on every ask, every change and on unmount; a response with an old id is dropped.
  const requestRef = useRef(0)

  useEffect(() => {
    const request = requestRef
    return () => {
      request.current++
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

  const open = projects.find((p) => p.id === openId) ?? null

  function handleOpen(project: Project) {
    invalidate()
    setOpenId(project.id)
    setForm(null)
    setIdeaDraft(project.idea)
    setQuestion('')
  }

  function handleClose() {
    invalidate()
    setOpenId(null)
    setForm(null)
  }

  function handleDelete(id: string) {
    invalidate()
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
    setIdeaFormDraft(project.idea)
    setForm({ mode: 'edit', id: project.id })
  }

  const formValid = cleanName(nameDraft) !== '' && cleanIdea(ideaFormDraft) !== ''

  function handleSubmit(ev: FormEvent) {
    ev.preventDefault()
    if (!form || !formValid) return
    const now = new Date().toISOString()
    if (form.mode === 'new') {
      const result = createProject(projectsRef.current, nameDraft, ideaFormDraft, newProjectId(), now)
      if (!result.ok) return
      commit(result.projects)
    } else {
      const result = updateProject(projectsRef.current, form.id, nameDraft, ideaFormDraft, now)
      if (!result.ok) return
      invalidate()
      commit(result.projects)
      if (openId === form.id) setIdeaDraft(cleanIdea(ideaFormDraft))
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

  function renderForm() {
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
        <label htmlFor="project-idea-form">Idea</label>
        <textarea
          id="project-idea-form"
          value={ideaFormDraft}
          maxLength={IDEA_MAX}
          onChange={(ev) => setIdeaFormDraft(ev.target.value)}
        />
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
    const askable = canAsk({ ...project, idea: ideaDraft })
    const last = project.lastAnswer
    const stale = last ? isStale(project, last) : false

    return (
      <div className="project-open">
        <div className="print-project">
          <h3>{project.name}</h3>
          <p className="project-idea">{project.idea}</p>
          <ul className="project-repos">
            {project.repos.map((r, i) => (
              <li key={r.id}>
                <span>{`${labels[i]} · saved ${r.savedAt.slice(0, 10)}`}</span>
                {dups.has(`${r.owner}/${r.repo}`.toLowerCase()) && (
                  <span className="project-tag">duplicate</span>
                )}
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Remove from project ${labels[i]}`}
                  data-repo={r.id}
                  onClick={handleRemove}
                >
                  Remove from project
                </button>
              </li>
            ))}
          </ul>
          {dupLines.map((line) => (
            <p key={line} className="project-note">
              {line}
            </p>
          ))}
          {last && (
            <div className="project-answer-block">
              {stale && <p className="project-stale">{STALE_LINE}</p>}
              <p className="project-note">{`answered ${last.answeredAt.slice(0, 10)}`}</p>
              <pre className="project-answer">{formatAssessment(last.assessment).join('\n')}</pre>
              <p className="project-disclaimer">{DISCLAIMER}</p>
            </div>
          )}
        </div>

        <div className="project-actions">
          <button type="button" className="secondary" onClick={() => startEdit(project)}>
            Edit project
          </button>
          <button type="button" className="secondary" onClick={handleClose}>
            Close project
          </button>
        </div>
        {form?.mode === 'edit' && form.id === project.id && renderForm()}

        <fieldset>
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
          {full && <p className="project-note">{FULL_REPOS_LINE}</p>}
          {offered.length === 0 && <p className="project-note">{EMPTY_OFFER_LINE}</p>}
        </fieldset>

        <label htmlFor="project-idea">Your idea</label>
        <textarea
          id="project-idea"
          value={ideaDraft}
          maxLength={IDEA_MAX}
          onChange={(ev) => handleIdea(project, ev.target.value)}
        />
        <p className="project-count">{`${ideaDraft.length}/${IDEA_MAX}`}</p>
        <label htmlFor="project-question">Your question (optional)</label>
        <textarea
          id="project-question"
          value={question}
          maxLength={QUESTION_MAX}
          onChange={(ev) => handleQuestion(ev.target.value)}
        />
        <p className="project-count">{`${question.length}/${QUESTION_MAX}`}</p>
        <button type="button" disabled={running || !askable} onClick={() => void handleAsk(project)}>
          Ask the crypt about this project
        </button>
        {!askable && <p className="project-note">{ASK_GATE_LINE}</p>}
        <div aria-live="polite">
          {running && <p className="project-thinking">the crypt is thinking…</p>}
          {error && <p className="project-error">{error}</p>}
        </div>

        <div className="project-actions">
          <button type="button" className="secondary" onClick={() => handleDownload(project)}>
            Download project (.zip)
          </button>
          <button type="button" className="secondary" onClick={handlePrint}>
            Save as PDF
          </button>
        </div>
      </div>
    )
  }

  return (
    <section className="projects" aria-labelledby="projects-title">
      <h2 id="projects-title">Projects</h2>
      {storageLine && <p className="project-error">{storageLine}</p>}
      <button
        type="button"
        disabled={!canCreateProject(projects.length)}
        onClick={startNew}
      >
        New project
      </button>
      {!canCreateProject(projects.length) && <p className="project-note">{FULL_PROJECTS_LINE}</p>}
      {form?.mode === 'new' && renderForm()}
      {sorted.length > 0 && (
        <ul className="project-list">
          {sorted.map((p) => (
            <li key={p.id}>
              <span className="project-name">{p.name}</span>
              <span className="project-count">{`${p.repos.length} of ${MAX_PROJECT_REPOS} repos`}</span>
              <button
                type="button"
                className="secondary"
                aria-label={`Open project ${p.name}`}
                onClick={() => handleOpen(p)}
              >
                Open project
              </button>
              <button
                type="button"
                className="secondary"
                aria-label={`Delete project ${p.name}`}
                onClick={() => handleDelete(p.id)}
              >
                Delete project
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && renderOpen(open)}
    </section>
  )
}
