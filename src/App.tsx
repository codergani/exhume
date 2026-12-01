import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './ui/theme.css'
import type { AppState } from './appState'
import { parseRepoUrl } from './lib/parseRepoUrl'
import { classifyStatus } from './lib/classifyStatus'
import { fetchRepoVitals } from './github/client'
import type { RepoVitals } from './github/client'
import type { DepRotReport } from './github/deps'
import { fetchDepRot } from './github/deps'
import { DEP_ROT_PENDING_LINE, describeDepRot, skippedReport } from './lib/depRot'
import { fetchForks } from './github/forks'
import { buildForkSummary, monthsSince, selectLivingForks } from './lib/forks'
import type { ForkResult } from './lib/forks'
import { fetchReadme } from './github/readme'
import { buildReadmeExcerpt, buildReadmePayload, buildReadmeUrl } from './lib/readme'
import type { ReadmeResult } from './lib/readme'
import { cleanReadmeText } from './lib/readmeClean'
import { runAutopsy } from './ai/provider'
import { buildFallbackReport } from './ai/fallback'
import { AutopsyAiError, AutopsySchemaError, GitHubRateLimitError } from './errors'
import { TerminalOutput } from './ui/TerminalOutput'
import { VitalsPanel } from './ui/VitalsPanel'
import { ForksPanel } from './ui/ForksPanel'
import { ReadmePanel } from './ui/ReadmePanel'
import { CaseFileList } from './ui/CaseFileList'
import { SampleLabel } from './ui/SampleLabel'
import { savedCases } from './cases'
import type { CaseFile } from './lib/caseFile'
import { ErrorBanner } from './ui/ErrorBanner'
import { ExportButtons } from './ui/ExportButtons'
import { ProjectBar } from './ui/ProjectBar'
import { ProjectFooter } from './ui/ProjectFooter'
import { progressLines, reportHeadings, reportLines } from './ui/lines'
import { prefersReducedMotion } from './ui/motion'

const INVALID_URL_MESSAGE =
  'That is not a grave I recognise. Enter a GitHub repository URL, e.g. https://github.com/owner/repo'

const STAGE_PAUSE_MS = 400

/** Saved samples carry no dependency measurement. They never show progress lines. */
const SKIPPED_DEP_ROT: DepRotReport = skippedReport('saved sample; not measured')

/** Measures dependency rot. Never throws: failures become a skipped report that is not cached. */
async function findDepRot(
  owner: string,
  repo: string,
): Promise<{ report: DepRotReport; cacheable: boolean }> {
  try {
    return { report: await fetchDepRot(owner, repo), cacheable: true }
  } catch (err) {
    if (err instanceof GitHubRateLimitError) {
      const reason = Number.isNaN(err.resetAt.getTime())
        ? 'the GitHub ledger is sealed; try again later'
        : `the GitHub ledger is sealed until ${err.resetAt.toLocaleTimeString()}; try again after then`
      return { report: skippedReport(reason), cacheable: false }
    }
    return {
      report: skippedReport('the registry did not answer; the report does not depend on it'),
      cacheable: false,
    }
  }
}

const RESTING_LINE = 'the spirits are resting for today; instrument readings only.'

/**
 * True for an AutopsyAiError flagged quotaExhausted (HTTP 429, per-day quota). Checked by
 * the flag, not by importing the provider's class, so it also works when the provider is mocked.
 */
function isQuotaExhausted(err: unknown): boolean {
  return (
    err instanceof AutopsyAiError &&
    (err as AutopsyAiError & { quotaExhausted?: boolean }).quotaExhausted === true
  )
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err))
}

/** Looks up living forks of a DEAD or DYING repo. Never throws: failures become 'unavailable'. */
async function findForks(owner: string, repo: string, vitals: RepoVitals): Promise<ForkResult> {
  try {
    const forks = await fetchForks(owner, repo)
    const now = new Date()
    const original = Date.parse(vitals.lastPushDate)
    const livingTotal = forks.filter(
      (f) =>
        !f.archived && monthsSince(f.lastPushDate, now) < 12 && Date.parse(f.lastPushDate) > original,
    ).length
    const living = selectLivingForks(forks, vitals.lastPushDate, now)
    return { status: 'available', living, inspected: forks.length, livingTotal }
  } catch (err) {
    if (err instanceof GitHubRateLimitError) {
      const time = err.resetAt.toLocaleTimeString()
      return {
        status: 'unavailable',
        message: `the fork registry is sealed until ${time}. the plan below does not depend on it; try again after then.`,
      }
    }
    return {
      status: 'unavailable',
      message: 'could not reach the fork registry. the plan below does not depend on it.',
    }
  }
}

const README_MISSING_MESSAGE = 'no readme was left with these remains.'

/** Reads the README. Never throws: failures and missing files become 'unavailable'. */
async function findReadme(owner: string, repo: string): Promise<ReadmeResult> {
  try {
    const text = await fetchReadme(owner, repo)
    if (text === null) return { status: 'unavailable', message: README_MISSING_MESSAGE }
    const ex = buildReadmeExcerpt(cleanReadmeText(text))
    if (ex.empty) return { status: 'unavailable', message: README_MISSING_MESSAGE }
    return { status: 'available', text: ex.text, truncated: ex.truncated, url: buildReadmeUrl(owner, repo) }
  } catch (err) {
    if (err instanceof GitHubRateLimitError) {
      if (Number.isNaN(err.resetAt.getTime())) {
        return {
          status: 'unavailable',
          message: 'the readme vault is sealed. the report does not depend on it; try again later.',
        }
      }
      return {
        status: 'unavailable',
        message: `the readme vault is sealed until ${err.resetAt.toLocaleTimeString()}. the report does not depend on it; try again after then.`,
      }
    }
    return {
      status: 'unavailable',
      message: 'could not read the readme. the report does not depend on it.',
    }
  }
}

function App() {
  const [state, setState] = useState<AppState>({ stage: 'IDLE' })
  const [url, setUrl] = useState('')
  const [inputError, setInputError] = useState<string | null>(null)
  // Increments on every run and on reset, so results from an abandoned run are ignored.
  const runRef = useRef(0)
  // In-memory cache of GitHub vitals (unauthenticated API allows 60 requests/hour).
  const vitalsCache = useRef(new Map<string, RepoVitals>())
  // The forks step outcome lives outside AppState. Only successful lookups are cached.
  const [forkResult, setForkResult] = useState<ForkResult | null>(null)
  const forksCache = useRef(new Map<string, ForkResult>())
  // The README step outcome also lives outside AppState. Only available results are cached.
  const [readmeResult, setReadmeResult] = useState<ReadmeResult | null>(null)
  // True when the FALLBACK report is shown because the AI's daily quota is used up.
  const [restingToday, setRestingToday] = useState(false)
  const readmeCache = useRef(new Map<string, ReadmeResult>())
  const depRotCache = useRef(new Map<string, DepRotReport>())
  // Set while a saved case file is shown; null for live analyses.
  const [sample, setSample] = useState<{ capturedAt: string; kind: 'fictional' | 'captured' } | null>(null)

  // Which repo the shown report belongs to, for the spec export. Null when idle.
  const [exportRepo, setExportRepo] = useState<{ owner: string; repo: string } | null>(null)

  async function consult(
    vitals: RepoVitals,
    depRot: DepRotReport,
    forks: ForkResult,
    readme: ReadmeResult,
    isCurrent: () => boolean,
  ) {
    setRestingToday(false)
    setState({ stage: 'CONSULTING', vitals, depRot })
    const summary = buildForkSummary(forks, new Date())
    try {
      const report = await runAutopsy(vitals, depRot, summary, buildReadmePayload(readme))
      if (isCurrent()) setState({ stage: 'RESULTS', vitals, depRot, report })
    } catch (err) {
      if (!isCurrent()) return
      if (err instanceof AutopsySchemaError || isQuotaExhausted(err)) {
        // Schema failure and an exhausted daily quota both end in the deterministic report.
        // A quota failure is not retryable, so there is no Retry button for it.
        setRestingToday(isQuotaExhausted(err))
        const report = buildFallbackReport(vitals, depRot, summary)
        setState({ stage: 'FALLBACK', vitals, depRot, report })
      } else {
        const error = err instanceof AutopsyAiError ? err : new AutopsyAiError(toError(err).message)
        setState({ stage: 'ERROR_AI', vitals, depRot, error })
      }
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (state.stage !== 'IDLE') return
    setSample(null)

    const parsed = parseRepoUrl(url)
    if (!parsed) {
      setInputError(INVALID_URL_MESSAGE) // no API call is made
      return
    }
    setInputError(null)
    setExportRepo({ owner: parsed.owner, repo: parsed.repo })

    const runId = ++runRef.current
    const isCurrent = () => runRef.current === runId

    setState({ stage: 'FETCHING' })
    const key = `${parsed.owner}/${parsed.repo}`.toLowerCase()
    let vitals: RepoVitals
    try {
      vitals = vitalsCache.current.get(key) ?? (await fetchRepoVitals(parsed.owner, parsed.repo))
      vitalsCache.current.set(key, vitals)
    } catch (err) {
      if (isCurrent()) setState({ stage: 'ERROR_GITHUB', error: toError(err) })
      return
    }
    if (!isCurrent()) return

    setState({ stage: 'EXAMINING', vitals })

    const loadForks = async (): Promise<ForkResult> => {
      if (classifyStatus(vitals) === 'ALIVE') return { status: 'skipped' }
      return forksCache.current.get(key) ?? (await findForks(parsed.owner, parsed.repo, vitals))
    }
    const loadReadme = async (): Promise<ReadmeResult> =>
      readmeCache.current.get(key) ?? (await findReadme(parsed.owner, parsed.repo))
    const loadDepRot = async (): Promise<{ report: DepRotReport; cacheable: boolean }> => {
      const cached = depRotCache.current.get(key)
      if (cached) return { report: cached, cacheable: true }
      return await findDepRot(parsed.owner, parsed.repo)
    }
    const [forks, readme, depRotResult] = await Promise.all([loadForks(), loadReadme(), loadDepRot()])
    if (!isCurrent()) return
    const depRot = depRotResult.report
    if (depRotResult.cacheable) depRotCache.current.set(key, depRot)
    if (forks.status === 'available') forksCache.current.set(key, forks)
    if (readme.status === 'available') readmeCache.current.set(key, readme)
    setForkResult(forks)
    setReadmeResult(readme)

    if (!prefersReducedMotion()) {
      await new Promise((resolve) => setTimeout(resolve, STAGE_PAUSE_MS))
      if (!isCurrent()) return
    }

    await consult(vitals, depRot, forks, readme, isCurrent)
  }

  /** ERROR_AI -> CONSULTING with the vitals already held; GitHub is not called again. */
  function handleRetry() {
    if (state.stage !== 'ERROR_AI') return
    if (!forkResult || !readmeResult) return
    const { vitals, depRot } = state
    const runId = ++runRef.current
    void consult(vitals, depRot, forkResult, readmeResult, () => runRef.current === runId)
  }

  /** Opens a frozen case file straight into RESULTS. No network, AI or cache access. */
  function handleOpenCase(c: CaseFile) {
    runRef.current++
    setInputError(null)
    setRestingToday(false)
    setForkResult(c.forks)
    setReadmeResult({ status: 'available', text: c.readme.text, truncated: c.readme.truncated, url: '' })
    setSample({ capturedAt: c.capturedAt, kind: c.source.kind })
    setExportRepo({ owner: c.owner, repo: c.repo })
    setState({ stage: 'RESULTS', vitals: c.vitals, depRot: SKIPPED_DEP_ROT, report: c.report })
  }

  function handleReset() {
    runRef.current++
    setSample(null)
    setInputError(null)
    setForkResult(null)
    setReadmeResult(null)
    setRestingToday(false)
    setExportRepo(null)
    setState({ stage: 'IDLE' })
  }

  const vitals = 'vitals' in state ? state.vitals : null
  const depLine = 'depRot' in state ? describeDepRot(state.depRot) : DEP_ROT_PENDING_LINE
  const lines = progressLines(state.stage, depLine)
  const finished = state.stage === 'RESULTS' || state.stage === 'FALLBACK'

  return (
    <main className="exhume">
      <h1>EXHUME</h1>
      <ProjectBar />
      <p className="tagline">autopsy and resurrection plan for abandoned repositories</p>

      {state.stage === 'IDLE' && (
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="repo-url">Repository URL</label>
          <input
            id="repo-url"
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://github.com/owner/repo"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={inputError ? 'repo-url-error' : undefined}
          />
          <button type="submit">Exhume</button>
        </form>
      )}
      {inputError && (
        <p id="repo-url-error" className="input-error" role="alert">
          {inputError}
        </p>
      )}
      {state.stage === 'IDLE' && <CaseFileList cases={savedCases} onOpen={handleOpenCase} />}

      {lines.length > 0 && !sample && (
        <TerminalOutput lines={lines} typewriterActive={false} label="Progress" />
      )}

      {sample && <SampleLabel capturedAt={sample.capturedAt} kind={sample.kind} />}

      {vitals && <VitalsPanel vitals={vitals} status={classifyStatus(vitals)} />}

      {forkResult && <ForksPanel result={forkResult} />}

      {state.stage === 'ERROR_GITHUB' && (
        <>
          <ErrorBanner error={state.error} />
          <div className="actions">
            <button type="button" onClick={handleReset}>
              Start over
            </button>
          </div>
        </>
      )}

      {state.stage === 'ERROR_AI' && (
        <>
          <ErrorBanner error={state.error} onRetry={handleRetry} />
          <div className="actions">
            <button type="button" className="secondary" onClick={handleReset}>
              Start over
            </button>
          </div>
        </>
      )}

      {(state.stage === 'RESULTS' || state.stage === 'FALLBACK') && (
        <TerminalOutput
          key={state.report.generatedAt}
          lines={reportLines(
            state.report,
            state.stage === 'FALLBACK',
            reportHeadings(classifyStatus(state.vitals), state.vitals.monthsSinceLastPush),
          )}
          typewriterActive
          label={state.stage === 'FALLBACK' ? 'Autopsy report (instrument readings only)' : 'Autopsy report'}
        />
      )}

      {state.stage === 'FALLBACK' && restingToday && (
        <p className="forks-note" role="status">
          {RESTING_LINE}
        </p>
      )}

      {(state.stage === 'RESULTS' || state.stage === 'FALLBACK') && exportRepo && (
        <ExportButtons
          input={{
            owner: exportRepo.owner,
            repo: exportRepo.repo,
            status: classifyStatus(state.vitals),
            vitals: state.vitals,
            report: state.report,
          }}
        />
      )}

      {readmeResult && finished && <ReadmePanel result={readmeResult} savedExcerpt={sample !== null} />}

      {finished && (
        <div className="actions">
          <button type="button" onClick={handleReset}>
            Analyse another
          </button>
        </div>
      )}

      <ProjectFooter />
    </main>
  )
}

export default App