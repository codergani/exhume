import { describe, expect, it } from 'vitest'
import { analyseForProject } from '../src/ui/analysis'
import type { AnalyseDeps, AnalyseResult } from '../src/ui/analysis'
import { AutopsyQuotaError } from '../src/ai/provider'
import { buildFallbackReport } from '../src/ai/fallback'
import { autopsyReportSchema } from '../src/ai/schema'
import { skippedReport } from '../src/lib/depRot'
import { buildForkSummary } from '../src/lib/forks'
import { parseCrypt, serializeCrypt } from '../src/lib/crypt'
import {
  AutopsyAiError,
  AutopsySchemaError,
  GitHubNotFoundError,
  GitHubRateLimitError,
} from '../src/errors'
import type { RepoVitals } from '../src/github/client'

const NOW = new Date('2025-06-01T12:00:00.000Z')

const DEAD: RepoVitals = {
  lastPushDate: '2021-01-01T00:00:00Z',
  archived: false,
  openIssueCount: 4,
  starCount: 10,
  monthsSinceLastPush: 40,
}
const ALIVE: RepoVitals = { ...DEAD, lastPushDate: '2025-05-01T00:00:00Z', monthsSinceLastPush: 1 }
const DEP_ROT = skippedReport('test')

const FORK = {
  owner: 'x',
  name: 'y',
  htmlUrl: 'https://github.com/x/y',
  starCount: 3,
  lastPushDate: '2025-05-01T00:00:00Z',
  archived: false,
}

const AI_REPORT = {
  ...buildFallbackReport(DEAD, DEP_ROT, buildForkSummary({ status: 'skipped' }, NOW)),
  causeOfDeath: 'the maintainer left; nothing else.',
}

interface Calls {
  vitals: number
  forks: number
  depRot: number
  autopsy: unknown[][]
}

function makeDeps(
  overrides: Partial<AnalyseDeps> = {},
  vitals: RepoVitals = DEAD,
): { deps: Partial<AnalyseDeps>; calls: Calls } {
  const calls: Calls = { vitals: 0, forks: 0, depRot: 0, autopsy: [] }
  const deps: Partial<AnalyseDeps> = {
    fetchRepoVitals: async () => {
      calls.vitals++
      return vitals
    },
    fetchForks: async () => {
      calls.forks++
      return [FORK]
    },
    fetchDepRot: async () => {
      calls.depRot++
      return DEP_ROT
    },
    runAutopsy: async (...args: unknown[]) => {
      calls.autopsy.push(args)
      return AI_REPORT
    },
    now: () => NOW,
    newId: () => 'fixed-id',
    ...overrides,
  }
  return { deps, calls }
}

function expectOk(r: AnalyseResult) {
  if (!r.ok) throw new Error(`expected success, got ${r.reason}`)
  return r
}

describe('analyseForProject', () => {
  it('returns the AI report and forks for a DEAD repo', async () => {
    const { deps, calls } = makeDeps()
    const r = expectOk(await analyseForProject('acme', 'lantern', deps))
    expect(r.aiFailed).toBe(false)
    expect(r.entry).toMatchObject({
      id: 'url-fixed-id',
      owner: 'acme',
      repo: 'lantern',
      savedAt: NOW.toISOString(),
      note: '',
      vitals: DEAD,
      report: AI_REPORT,
    })
    expect(r.entry.forks.status).toBe('available')
    expect(calls.forks).toBe(1)
    expect(calls.autopsy).toHaveLength(1)
    expect(calls.autopsy[0]).toHaveLength(3) // no README argument
  })

  it('skips forks for an ALIVE repo without calling fetchForks', async () => {
    const { deps, calls } = makeDeps({}, ALIVE)
    const r = expectOk(await analyseForProject('acme', 'lantern', deps))
    expect(r.entry.forks).toEqual({ status: 'skipped' })
    expect(calls.forks).toBe(0)
  })

  it('saves unavailable forks as skipped and still succeeds', async () => {
    const { deps } = makeDeps({
      fetchForks: async () => {
        throw new Error('down')
      },
    })
    const r = expectOk(await analyseForProject('acme', 'lantern', deps))
    expect(r.entry.forks).toEqual({ status: 'skipped' })
    expect(r.aiFailed).toBe(false)
  })

  it('uses a skipped dependency report when the dependency step fails', async () => {
    const { deps, calls } = makeDeps({
      fetchDepRot: async () => {
        throw new Error('registry down')
      },
    })
    const r = expectOk(await analyseForProject('acme', 'lantern', deps))
    expect(r.aiFailed).toBe(false)
    expect(calls.autopsy[0][1]).toMatchObject({
      skipped: true,
      skipReason: 'the registry did not answer; the report does not depend on it',
    })
  })

  const aiErrors: Array<[string, () => unknown]> = [
    ['quota', () => new AutopsyQuotaError('quota')],
    ['timeout', () => new AutopsyAiError('request timed out')],
    ['schema', () => new AutopsySchemaError({ bad: true })],
  ]
  it.each(aiErrors)('falls back to instrument readings on %s failure', async (_n, make) => {
    const { deps } = makeDeps({
      runAutopsy: async () => {
        throw make()
      },
    })
    const r = expectOk(await analyseForProject('acme', 'lantern', deps))
    expect(r.aiFailed).toBe(true)
    const summary = buildForkSummary(r.entry.forks, NOW)
    const expected = buildFallbackReport(DEAD, DEP_ROT, summary)
    expect(r.entry.report.causeOfDeath).toBe(expected.causeOfDeath)
    expect(r.entry.report.steps).toEqual(expected.steps)
  })

  it('maps a 404 to not-found', async () => {
    const { deps, calls } = makeDeps({
      fetchRepoVitals: async () => {
        throw new GitHubNotFoundError('u')
      },
    })
    const r = await analyseForProject('acme', 'lantern', deps)
    expect(r).toEqual({
      ok: false,
      reason: 'not-found',
      line: 'no such grave: acme/lantern was not found.',
    })
    expect(calls.autopsy).toHaveLength(0)
  })

  it('maps a rate limit to a line holding the reset time', async () => {
    const resetAt = new Date('2025-06-01T13:30:00Z')
    const { deps } = makeDeps({
      fetchRepoVitals: async () => {
        throw new GitHubRateLimitError(resetAt)
      },
    })
    const r = await analyseForProject('acme', 'lantern', deps)
    expect(r).toEqual({
      ok: false,
      reason: 'rate-limit',
      line: `the GitHub ledger is sealed until ${resetAt.toLocaleTimeString()}; try again after then.`,
    })
  })

  it('uses the short rate-limit line for an invalid reset date', async () => {
    const { deps } = makeDeps({
      fetchRepoVitals: async () => {
        const err = new GitHubRateLimitError(NOW)
        Object.defineProperty(err, 'resetAt', { value: new Date(NaN) })
        throw err
      },
    })
    const r = await analyseForProject('acme', 'lantern', deps)
    expect(r).toEqual({
      ok: false,
      reason: 'rate-limit',
      line: 'the GitHub ledger is sealed; try again after a while.',
    })
  })

  it('maps any other vitals failure to network', async () => {
    const { deps, calls } = makeDeps({
      fetchRepoVitals: async () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const r = await analyseForProject('acme', 'lantern', deps)
    expect(r).toEqual({
      ok: false,
      reason: 'network',
      line: 'could not reach GitHub; try again in a moment.',
    })
    expect(calls.autopsy).toHaveLength(0)
  })

  it('produces an entry that survives crypt snapshot validation', async () => {
    const { deps } = makeDeps()
    const r = expectOk(await analyseForProject('acme', 'lantern', deps))
    const back = parseCrypt(serializeCrypt([r.entry]), autopsyReportSchema)
    expect(back).toEqual([r.entry])
  })

  it('is deterministic with injected now and newId', async () => {
    const a = await analyseForProject('acme', 'lantern', makeDeps().deps)
    const b = await analyseForProject('acme', 'lantern', makeDeps().deps)
    expect(a).toEqual(b)
  })

  it('never throws, even when dependencies throw synchronously', async () => {
    const boom = () => {
      throw new Error('sync')
    }
    const syncVitals = makeDeps({ fetchRepoVitals: boom as never })
    expect(await analyseForProject('a', 'b', syncVitals.deps)).toMatchObject({
      ok: false,
      reason: 'network',
    })

    const syncRest = makeDeps({
      fetchForks: boom as never,
      fetchDepRot: boom as never,
      runAutopsy: boom as never,
    })
    expect(await analyseForProject('a', 'b', syncRest.deps)).toMatchObject({
      ok: true,
      aiFailed: true,
    })

    const syncClock = makeDeps({ now: boom as never })
    expect(await analyseForProject('a', 'b', syncClock.deps)).toMatchObject({ ok: false })
  })
})
