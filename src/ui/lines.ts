import type { AutopsyReport } from '../ai/fallback'
import type { AppState } from '../appState'
import type { RepoStatus } from '../lib/classifyStatus'
import { statusLabel } from '../lib/statusLabel'
import { DEP_ROT_PENDING_LINE } from '../lib/depRot'

export const FALLBACK_MARKER =
  'the spirits are silent \u2014 showing instrument readings only.'

/** Staged progress lines for the current stage (Requirement 5.1). */
export function progressLines(
  stage: AppState['stage'],
  depRotLine: string = DEP_ROT_PENDING_LINE,
  elapsedSeconds?: number,
): string[] {
  const consulting =
    stage === 'CONSULTING' && typeof elapsedSeconds === 'number'
      ? `> consulting the spirits\u2026 ${elapsedSeconds}s`
      : '> consulting the spirits\u2026'
  const LINES = [
    '> fetching vitals from GitHub\u2026',
    '> examining the remains\u2026',
    depRotLine,
    consulting,
  ]
  switch (stage) {
    case 'IDLE':
      return []
    case 'FETCHING':
    case 'ERROR_GITHUB':
      return LINES.slice(0, 1)
    case 'EXAMINING':
      return LINES.slice(0, 3)
    default:
      return LINES
  }
}

export interface ReportHeadings {
  cause: string
  plan: string
}

const DEAD_HEADINGS: ReportHeadings = { cause: 'CAUSE OF DEATH', plan: 'RESURRECTION PLAN' }

/**
 * Report headings by status. DEAD and DYING keep the autopsy wording; a living repo gets
 * neutral headings. HIBERNATING comes from the presentational statusLabel function.
 */
export function reportHeadings(status: RepoStatus, monthsSinceLastPush: number): ReportHeadings {
  const label = statusLabel(status, monthsSinceLastPush)
  if (label === 'HIBERNATING') return { cause: 'WHAT TO WATCH', plan: 'WAKE-UP PLAN' }
  if (label === 'ALIVE') return { cause: 'WHAT TO WATCH', plan: 'CARE PLAN' }
  return DEAD_HEADINGS
}

/**
 * Terminal lines for a finished report; the fallback marker comes first when asked.
 * Headings default to the DEAD/DYING wording; App.tsx passes reportHeadings(...).
 */
export function reportLines(
  report: AutopsyReport,
  withMarker = false,
  headings: ReportHeadings = DEAD_HEADINGS,
): string[] {
  const out: string[] = []
  if (withMarker) out.push(FALLBACK_MARKER, '')
  if (report.overview) {
    const one = (s: string) => s.replace(/\s+/g, ' ').trim()
    const { purpose, audience, quickStart } = report.overview
    out.push('OVERVIEW', `Purpose: ${one(purpose)}`, `Audience: ${one(audience)}`)
    if (quickStart.length > 0) {
      out.push('Quick start:')
      quickStart.forEach((step, i) => out.push(`  ${i + 1}. ${one(step)}`))
    }
    out.push('')
  }
  out.push(headings.cause, report.causeOfDeath, '', `SEVERITY: ${report.severity.toUpperCase()}`, '')
  out.push(headings.plan)
  for (const step of report.steps) {
    out.push(`${step.order}. ${step.action}`, `   ${step.rationale}`)
  }
  return out
}