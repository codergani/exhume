export const MAX_DEPS_CHECKED = 15

export const DEP_ROT_PENDING_LINE = '  dependency rot: examining\u2026'

export interface DepPick {
  name: string
  current: string
  currentMajor: number
}

export interface CheckedDep extends DepPick {
  latest: string
}

export interface OutdatedEntry {
  name: string
  current: string
  latest: string
  majorsBehind: number
}

export interface DepRotShape {
  packageName: string
  dependenciesChecked: number
  outdatedDeps: OutdatedEntry[]
  skipped: boolean
  skipReason: string | undefined
}

/** Major version of a semver range, or null when it cannot be read as one. */
export function parseMajor(range: string): number | null {
  const trimmed = range.trim()
  if (trimmed === '' || /[:/]/.test(trimmed)) return null
  const first = trimmed.split('||')[0].trim().replace(/^[\^~><=v\s]+/, '')
  const match = /^(\d+)/.exec(first)
  return match ? parseInt(match[1], 10) : null
}

const REGISTRY_NAME = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/

export function isRegistryName(name: string): boolean {
  return REGISTRY_NAME.test(name)
}

/** Picks up to `max` checkable dependencies in file order. Null when `pkg` is not an object. */
export function selectDependencies(
  pkg: unknown,
  max = MAX_DEPS_CHECKED,
): { packageName: string; picks: DepPick[] } | null {
  if (typeof pkg !== 'object' || pkg === null || Array.isArray(pkg)) return null
  const obj = pkg as Record<string, unknown>
  const packageName = typeof obj.name === 'string' ? obj.name : ''
  const picks: DepPick[] = []
  const seen = new Set<string>()
  for (const field of ['dependencies', 'devDependencies']) {
    const section = obj[field]
    if (typeof section !== 'object' || section === null || Array.isArray(section)) continue
    for (const [name, range] of Object.entries(section as Record<string, unknown>)) {
      if (picks.length >= max) break
      if (typeof range !== 'string' || !isRegistryName(name) || seen.has(name)) continue
      const currentMajor = parseMajor(range)
      if (currentMajor === null) continue
      seen.add(name)
      picks.push({ name, current: range, currentMajor })
    }
  }
  return { packageName, picks }
}

export function buildDepRotReport(packageName: string, checked: CheckedDep[]): DepRotShape {
  const outdatedDeps: OutdatedEntry[] = []
  for (const dep of checked) {
    const latestMajor = parseMajor(dep.latest)
    if (latestMajor === null) continue
    const majorsBehind = latestMajor - dep.currentMajor
    if (majorsBehind > 0) {
      outdatedDeps.push({ name: dep.name, current: dep.current, latest: dep.latest, majorsBehind })
    }
  }
  outdatedDeps.sort((a, b) => b.majorsBehind - a.majorsBehind || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return {
    packageName,
    dependenciesChecked: checked.length,
    outdatedDeps,
    skipped: false,
    skipReason: undefined,
  }
}

export function skippedReport(reason: string): DepRotShape {
  return { packageName: '', dependenciesChecked: 0, outdatedDeps: [], skipped: true, skipReason: reason }
}

/** The progress line for a finished dependency-rot step. */
export function describeDepRot(report: DepRotShape): string {
  if (report.skipped) return `  dependency rot: skipped (${report.skipReason})`
  const n = report.dependenciesChecked
  const k = report.outdatedDeps.length
  if (k === 0) return `  dependency rot: none of ${n} checked are behind`
  const m = Math.max(...report.outdatedDeps.map((d) => d.majorsBehind))
  return `  dependency rot: ${k} of ${n} checked are behind, up to ${m} major${m === 1 ? '' : 's'}`
}
