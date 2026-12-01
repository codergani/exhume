import { fetchPackageJson } from './client'
import { buildDepRotReport, selectDependencies, skippedReport } from '../lib/depRot'
import type { CheckedDep, DepPick } from '../lib/depRot'

const REGISTRY_TIMEOUT_MS = 8000
const READ_ERROR = 'package.json could not be read'

export interface OutdatedDep {
  name: string
  current: string   // version range from package.json, e.g. "^17.0.0"
  latest: string    // latest version from npm registry, e.g. "18.3.1"
  majorsBehind: number
}

export interface DepRotReport {
  packageName: string
  dependenciesChecked: number
  outdatedDeps: OutdatedDep[]
  skipped: boolean
  skipReason: string | undefined
}

async function fetchLatest(pick: DepPick): Promise<CheckedDep> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REGISTRY_TIMEOUT_MS)
  try {
    const res = await fetch(`https://registry.npmjs.org/${pick.name}/latest`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`npm registry error: ${res.status}`)
    const data = (await res.json()) as { version?: unknown }
    if (typeof data?.version !== 'string' || data.version === '') {
      throw new Error('npm registry reply had no version')
    }
    return { ...pick, latest: data.version }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Measures dependency rot from the root package.json. A dependency whose registry lookup
 * fails, times out or has no usable version is dropped, and the report covers only the
 * packages that answered (dependenciesChecked counts those). If every lookup fails this
 * throws, so the caller skips the step. A missing package.json gives a skipped report, and
 * GitHub rate limits propagate as GitHubRateLimitError.
 */
export async function fetchDepRot(owner: string, repo: string): Promise<DepRotReport> {
  const text = await fetchPackageJson(owner, repo)
  if (text === null) return skippedReport('no package.json at the root; nothing to measure')

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error(READ_ERROR)
  }
  const selected = selectDependencies(parsed)
  if (selected === null) throw new Error(READ_ERROR)
  if (selected.picks.length === 0) return skippedReport('no registry dependencies to measure')

  const settled = await Promise.allSettled(selected.picks.map(fetchLatest))
  const checked = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (checked.length === 0) throw new Error('no registry lookup answered')
  return buildDepRotReport(selected.packageName, checked)
}
