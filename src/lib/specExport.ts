/**
 * Pure generators for the Kiro spec export (requirements.md and tasks.md).
 * No I/O, no clock, no randomness: the only date written is report.generatedAt.
 */

export interface ExportableStep {
  order: number
  action: string
  rationale: string
}

export interface ExportableRecommendation {
  kind: 'adopt-fork' | 'revive-original'
  fork?: string
  reason: string
}

export interface ExportableOverview {
  purpose: string
  audience: string
  quickStart: string[]
}

export interface ExportableReport {
  causeOfDeath: string
  severity: 'critical' | 'serious' | 'stable'
  steps: ExportableStep[]
  generatedAt: string
  recommendation?: ExportableRecommendation
  overview?: ExportableOverview
}

export interface ExportInput {
  owner: string
  repo: string
  status: 'DEAD' | 'DYING' | 'ALIVE'
  vitals: {
    lastPushDate: string
    archived: boolean
    openIssueCount: number
    starCount: number
    monthsSinceLastPush: number
  }
  report: ExportableReport
}

const PLACEHOLDER = '(no detail provided)'

/**
 * Collapses whitespace to single spaces, trims, backslash-escapes a leading
 * Markdown construct and escapes triple backticks. Empty input becomes a placeholder.
 */
export function toSingleLine(text: string): string {
  let line = text.replace(/\s+/g, ' ').trim()
  line = line.replace(/```/g, '\\`\\`\\`')
  if (line === '') return PLACEHOLDER
  if (/^(\[ \]|\[x\])/i.test(line)) {
    line = `\\${line}`
  } else if (/^\d+[.)]/.test(line)) {
    line = line.replace(/^(\d+)([.)])/, '$1\\$2')
  } else if (/^[-*+#>]/.test(line)) {
    line = `\\${line}`
  }
  return line
}

export function buildTasksMd(input: ExportInput): string {
  const { owner, repo, report } = input
  const lines: string[] = [
    `# Implementation Plan: ${owner}/${repo}`,
    '',
    '## Overview',
    '',
    `Revive ${owner}/${repo} following its Exhume autopsy. Cause of death: ${toSingleLine(report.causeOfDeath)}`,
    '',
    '## Tasks',
    '',
  ]
  report.steps.forEach((step, i) => {
    lines.push(`- [ ] ${i + 1}. ${toSingleLine(step.action)}`)
    lines.push(`  - ${toSingleLine(step.rationale)}`)
    lines.push('')
  })
  // Kiro's tasks.md format requires a Notes section and a Task Dependency Graph.
  // The plan steps run one after another, so each wave holds one task.
  const waves = report.steps.map((_step, i) => ({ id: i, tasks: [String(i + 1)] }))
  lines.push(
    '## Notes',
    '',
    '- Exported by Exhume from a saved autopsy report. Verify each step against the repository before you build.',
    '- The steps run in order; each depends on the one before it.',
    '',
    '## Task Dependency Graph',
    '',
    '```json',
    JSON.stringify({ waves }, null, 2),
    '```',
  )
  return `${lines.join('\n').replace(/\n+$/, '')}\n`
}

export function buildRequirementsMd(input: ExportInput): string {
  const { owner, repo, status, report } = input
  const lines: string[] = [
    '# Requirements Document',
    '',
    '## Introduction',
    '',
    `This spec was exported from an Exhume autopsy of ${owner}/${repo}, classified ${status}.`,
    `Cause of death: ${toSingleLine(report.causeOfDeath)} Generated ${report.generatedAt}.`,
    '',
    '## Requirements',
    '',
  ]
  report.steps.forEach((step, i) => {
    const action = toSingleLine(step.action)
    lines.push(`### Requirement ${i + 1}: ${action}`)
    lines.push('')
    lines.push(
      `**User Story:** As a maintainer, I want to ${action}, so that the project moves toward revival.`,
    )
    lines.push('')
    lines.push('#### Acceptance Criteria')
    lines.push('')
    lines.push(`1. THE System SHALL ${toSingleLine(step.rationale)}`)
    lines.push('')
  })
  const rec = report.recommendation
  if (rec) {
    const choice =
      rec.kind === 'adopt-fork'
        ? `adopting the fork ${toSingleLine(rec.fork ?? '')}`
        : 'reviving the original repository'
    lines.push(`### Requirement ${report.steps.length + 1}: Resurrection path`)
    lines.push('')
    lines.push(
      '**User Story:** As a maintainer, I want to know whether to adopt a fork or revive the original, so that I choose the cheapest path.',
    )
    lines.push('')
    lines.push('#### Acceptance Criteria')
    lines.push('')
    lines.push(`1. THE System SHALL recommend ${choice}: ${toSingleLine(rec.reason)}`)
    lines.push('')
  }
  return `${lines.join('\n').replace(/\n+$/, '')}\n`
}
