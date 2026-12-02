import { fetchRepoVitals } from '../github/client'
import type { RepoVitals } from '../github/client'
import { fetchDepRot } from '../github/deps'
import type { DepRotReport } from '../github/deps'
import { fetchForks } from '../github/forks'
import { fetchReadme } from '../github/readme'
import { skippedReport } from '../lib/depRot'
import { buildForkSummary, monthsSince, selectLivingForks } from '../lib/forks'
import type { ForkResult } from '../lib/forks'
import { buildReadmeExcerpt, buildReadmeUrl } from '../lib/readme'
import type { ReadmeResult } from '../lib/readme'
import { cleanReadmeText } from '../lib/readmeClean'
import { classifyStatus } from '../lib/classifyStatus'
import type { CryptEntry } from '../lib/crypt'
import { runAutopsy } from '../ai/provider'
import { buildFallbackReport } from '../ai/fallback'
import { GitHubNotFoundError, GitHubRateLimitError } from '../errors'
import { newRepoId } from './projectStorage'

type DepRotResult = { report: DepRotReport; cacheable: boolean }

/** Measures dependency rot with the given fetcher. Never throws: failures become a skipped report that is not cached. */
async function findDepRotWith(
  fetchDeps: typeof fetchDepRot,
  owner: string,
  repo: string,
): Promise<DepRotResult> {
  try {
    return { report: await fetchDeps(owner, repo), cacheable: true }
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

/** Measures dependency rot. Never throws: failures become a skipped report that is not cached. */
export async function findDepRot(owner: string, repo: string): Promise<DepRotResult> {
  return findDepRotWith(fetchDepRot, owner, repo)
}

/** Looks up living forks with the given fetcher. Never throws: failures become 'unavailable'. */
async function findForksWith(
  fetchFork: typeof fetchForks,
  owner: string,
  repo: string,
  vitals: RepoVitals,
): Promise<ForkResult> {
  try {
    const forks = await fetchFork(owner, repo)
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

/** Looks up living forks of a DEAD or DYING repo. Never throws: failures become 'unavailable'. */
export async function findForks(owner: string, repo: string, vitals: RepoVitals): Promise<ForkResult> {
  return findForksWith(fetchForks, owner, repo, vitals)
}

const README_MISSING_MESSAGE = 'no readme was left with these remains.'

/** Reads the README. Never throws: failures and missing files become 'unavailable'. */
export async function findReadme(owner: string, repo: string): Promise<ReadmeResult> {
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

export interface AnalyseDeps {
  fetchRepoVitals: typeof fetchRepoVitals
  fetchForks: typeof fetchForks
  fetchDepRot: typeof fetchDepRot
  runAutopsy: typeof runAutopsy
  now: () => Date
  /** Returns the id WITHOUT the `url-` prefix; analyseForProject adds it. */
  newId: () => string
}

export type AnalyseResult =
  | { ok: true; entry: CryptEntry; aiFailed: boolean }
  | { ok: false; reason: 'invalid-url' | 'rate-limit' | 'not-found' | 'network'; line: string }

const NETWORK_LINE = 'could not reach GitHub; try again in a moment.'

function failureFor(err: unknown, owner: string, repo: string): AnalyseResult {
  if (err instanceof GitHubRateLimitError) {
    const line = Number.isNaN(err.resetAt.getTime())
      ? 'the GitHub ledger is sealed; try again after a while.'
      : `the GitHub ledger is sealed until ${err.resetAt.toLocaleTimeString()}; try again after then.`
    return { ok: false, reason: 'rate-limit', line }
  }
  if (err instanceof GitHubNotFoundError) {
    return { ok: false, reason: 'not-found', line: `no such grave: ${owner}/${repo} was not found.` }
  }
  return { ok: false, reason: 'network', line: NETWORK_LINE }
}

/**
 * Analyses one repo for a project: vitals, forks (DEAD or DYING only), dependency rot, then one
 * AI call with no README. Returns a crypt-shaped entry that is never written to the crypt.
 * Never throws and never logs. Dependencies are resolved lazily, inside the call.
 */
export async function analyseForProject(
  owner: string,
  repo: string,
  deps?: Partial<AnalyseDeps>,
): Promise<AnalyseResult> {
  try {
    const getVitals = deps?.fetchRepoVitals ?? fetchRepoVitals
    let vitals: RepoVitals
    try {
      vitals = await getVitals(owner, repo)
    } catch (err) {
      return failureFor(err, owner, repo)
    }

    const forks: ForkResult =
      classifyStatus(vitals) === 'ALIVE'
        ? { status: 'skipped' }
        : await findForksWith(deps?.fetchForks ?? fetchForks, owner, repo, vitals)

    const { report: depRot } = await findDepRotWith(deps?.fetchDepRot ?? fetchDepRot, owner, repo)

    const now = deps?.now ?? (() => new Date())
    const summary = buildForkSummary(forks, now())
    let report
    let aiFailed = false
    try {
      report = await (deps?.runAutopsy ?? runAutopsy)(vitals, depRot, summary)
    } catch {
      report = buildFallbackReport(vitals, depRot, summary)
      aiFailed = true
    }

    const id = (deps?.newId ?? newRepoId)()
    const entry: CryptEntry = {
      id: `url-${id}`,
      owner,
      repo,
      savedAt: now().toISOString(),
      note: '',
      vitals,
      forks: forks.status === 'unavailable' ? { status: 'skipped' } : forks,
      report,
    }
    return { ok: true, entry, aiFailed }
  } catch {
    return { ok: false, reason: 'network', line: NETWORK_LINE }
  }
}
