/**
 * Pure helpers for the crypt advisor.
 * No I/O, no clock reads, no randomness. Imports nothing from src/ui, src/github or src/ai.
 */
import type { CryptEntry } from './crypt'
import { buildForkSummary } from './forks'
import type { ForkSummary } from './forks'

export const ADVISOR_MIN = 2
export const ADVISOR_MAX = 3
export const QUESTION_MAX = 300

export type Verdict = 'use' | 'watch' | 'skip'

export interface AdvisorRepoPayload {
  repo: string // owner/repo
  savedAt: string
  vitals: CryptEntry['vitals']
  forks: ForkSummary
  report: {
    causeOfDeath: string
    severity: string
    steps: Array<{ order: number; action: string; rationale: string }>
    recommendation?: CryptEntry['report']['recommendation']
  }
  note: string
}

export interface AdvisorPayload {
  question: string
  repos: AdvisorRepoPayload[]
}

export interface AdvisorItem {
  repo: string
  verdict: Verdict
  alreadyExists: string
  risks: string
  nextStep: string
}

export interface AdvisorAnswer {
  items: AdvisorItem[]
  overall: string
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g

export function canAsk(entries: CryptEntry[]): boolean {
  return entries.length >= ADVISOR_MIN
}

export function toggleSelection(
  selected: string[],
  id: string,
  max: number = ADVISOR_MAX,
): string[] {
  if (selected.includes(id)) return selected.filter((s) => s !== id)
  if (selected.length >= max) return [...selected]
  return [...selected, id]
}

export function cleanQuestion(raw: string): string {
  let text = raw.replace(/\s+/g, ' ').replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim()
  if (text.length > QUESTION_MAX) {
    text = text.slice(0, QUESTION_MAX)
    const last = text.charCodeAt(text.length - 1)
    if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1)
    text = text.trim()
  }
  return text
}

export function validateAsk(selectedCount: number, question: string): string | null {
  if (selectedCount < ADVISOR_MIN || selectedCount > ADVISOR_MAX) {
    return 'pick two or three graves.'
  }
  if (cleanQuestion(question) === '') return 'ask a question first.'
  return null
}

export function buildAdvisorPayload(entries: CryptEntry[], question: string): AdvisorPayload {
  return {
    question: cleanQuestion(question),
    repos: entries.map((entry) => {
      const report: AdvisorRepoPayload['report'] = {
        causeOfDeath: entry.report.causeOfDeath,
        severity: entry.report.severity,
        steps: entry.report.steps.map((s) => ({
          order: s.order,
          action: s.action,
          rationale: s.rationale,
        })),
      }
      if (entry.report.recommendation) {
        report.recommendation = { ...entry.report.recommendation }
      }
      return {
        repo: `${entry.owner}/${entry.repo}`,
        savedAt: entry.savedAt,
        vitals: {
          lastPushDate: entry.vitals.lastPushDate,
          archived: entry.vitals.archived,
          openIssueCount: entry.vitals.openIssueCount,
          starCount: entry.vitals.starCount,
          monthsSinceLastPush: entry.vitals.monthsSinceLastPush,
        },
        forks: buildForkSummary(entry.forks, new Date(entry.savedAt)),
        report,
        note: entry.note,
      }
    }),
  }
}

export function matchReply(
  reply: { repos: AdvisorItem[]; overall: string },
  chosenRepos: string[],
): { ok: true; items: AdvisorItem[]; overall: string } | { ok: false } {
  if (reply.repos.length !== chosenRepos.length) return { ok: false }
  const byName = new Map<string, AdvisorItem>()
  for (const item of reply.repos) {
    const key = item.repo.toLowerCase()
    if (byName.has(key)) return { ok: false }
    byName.set(key, item)
  }
  const items: AdvisorItem[] = []
  const used = new Set<string>()
  for (const name of chosenRepos) {
    const key = name.toLowerCase()
    const item = byName.get(key)
    if (!item || used.has(key)) return { ok: false }
    used.add(key)
    items.push(item)
  }
  return { ok: true, items, overall: reply.overall }
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function formatAdvisorLines(items: AdvisorItem[], overall: string): string[] {
  const lines: string[] = []
  for (const item of items) {
    lines.push(`${oneLine(item.repo)}: ${item.verdict.toUpperCase()}`)
    lines.push(`  already exists: ${oneLine(item.alreadyExists)}`)
    lines.push(`  risks: ${oneLine(item.risks)}`)
    lines.push(`  next step: ${oneLine(item.nextStep)}`)
  }
  lines.push('')
  lines.push(`overall: ${oneLine(overall)}`)
  return lines
}
