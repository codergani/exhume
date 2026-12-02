/**
 * Pure functions for the saved-report crypt.
 * No I/O, no clock reads, no randomness. Imports nothing from src/ui, src/github or src/ai.
 */
import type { CaseReport, CaseVitals, ReportValidator } from './caseFile'
import type { ForkCandidate, ForkResult } from './forks'

export const CRYPT_KEY = 'exhume.crypt.v1'
export const MAX_ENTRIES = 20
export const NOTE_MAX = 300

export interface CryptEntry {
  id: string
  owner: string
  repo: string
  savedAt: string
  note: string
  vitals: CaseVitals
  forks: Extract<ForkResult, { status: 'available' | 'skipped' }>
  report: CaseReport
}

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/
const NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/
const ISO_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/
// Every control character except \n (U+000A).
// eslint-disable-next-line no-control-regex
const BAD_NOTE_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/
// eslint-disable-next-line no-control-regex
const BAD_NOTE_CHARS_GLOBAL = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g
const GITHUB_PREFIX = 'https://github.com/'

type Rec = Record<string, unknown>

function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isIso(v: unknown): v is string {
  return typeof v === 'string' && ISO_PATTERN.test(v) && !Number.isNaN(Date.parse(v))
}

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0
}

function isName(v: unknown): v is string {
  return typeof v === 'string' && NAME_PATTERN.test(v)
}

function parseFork(v: unknown): ForkCandidate | null {
  if (!isRec(v)) return null
  if (!isName(v.owner) || !isName(v.name)) return null
  if (typeof v.htmlUrl !== 'string' || !v.htmlUrl.startsWith(GITHUB_PREFIX)) return null
  if (!isCount(v.starCount) || !isIso(v.lastPushDate)) return null
  if (typeof v.archived !== 'boolean') return null
  return {
    owner: v.owner,
    name: v.name,
    htmlUrl: v.htmlUrl,
    starCount: v.starCount,
    lastPushDate: v.lastPushDate,
    archived: v.archived,
  }
}

function parseVitals(v: unknown): CaseVitals | null {
  if (!isRec(v)) return null
  if (!isIso(v.lastPushDate) || typeof v.archived !== 'boolean') return null
  if (!isCount(v.openIssueCount) || !isCount(v.starCount) || !isCount(v.monthsSinceLastPush)) {
    return null
  }
  return {
    lastPushDate: v.lastPushDate,
    archived: v.archived,
    openIssueCount: v.openIssueCount,
    starCount: v.starCount,
    monthsSinceLastPush: v.monthsSinceLastPush,
  }
}

function parseForks(f: unknown): CryptEntry['forks'] | null {
  if (!isRec(f)) return null
  if (f.status === 'skipped') return { status: 'skipped' }
  if (f.status !== 'available') return null
  if (!Array.isArray(f.living) || f.living.length > 3) return null
  if (!isCount(f.inspected) || !isCount(f.livingTotal)) return null
  if (f.livingTotal < f.living.length || f.inspected < f.livingTotal) return null
  const living: ForkCandidate[] = []
  for (const item of f.living as unknown[]) {
    const fork = parseFork(item)
    if (!fork) return null
    living.push(fork)
  }
  return { status: 'available', living, inspected: f.inspected, livingTotal: f.livingTotal }
}

function parseReport(
  raw: unknown,
  validateReport: ReportValidator<Omit<CaseReport, 'generatedAt'>>,
): CaseReport | null {
  if (!isRec(raw)) return null
  const parsed = validateReport.safeParse(raw)
  if (!parsed.success) return null
  if (!isIso(raw.generatedAt)) return null
  const d = parsed.data
  const report: CaseReport = {
    causeOfDeath: d.causeOfDeath,
    severity: d.severity,
    steps: d.steps.map((s) => ({ order: s.order, action: s.action, rationale: s.rationale })),
    generatedAt: raw.generatedAt,
  }
  if (d.recommendation) report.recommendation = { ...d.recommendation }
  if (d.overview) {
    report.overview = {
      purpose: d.overview.purpose,
      audience: d.overview.audience,
      quickStart: [...d.overview.quickStart],
    }
  }
  return report
}

function parseEntry(
  raw: unknown,
  validateReport: ReportValidator<Omit<CaseReport, 'generatedAt'>>,
): CryptEntry | null {
  if (!isRec(raw)) return null
  const { id, owner, repo, savedAt, note } = raw
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null
  if (!isName(owner) || !isName(repo)) return null
  if (!isIso(savedAt)) return null
  if (typeof note !== 'string' || note.length > NOTE_MAX || BAD_NOTE_CHARS.test(note)) return null
  const vitals = parseVitals(raw.vitals)
  if (!vitals) return null
  const forks = parseForks(raw.forks)
  if (!forks) return null
  const report = parseReport(raw.report, validateReport)
  if (!report) return null
  return { id, owner, repo, savedAt, note, vitals, forks, report }
}

function compareEntries(a: CryptEntry, b: CryptEntry): number {
  const diff = Date.parse(b.savedAt) - Date.parse(a.savedAt)
  if (diff !== 0) return diff
  if (a.id < b.id) return -1
  if (a.id > b.id) return 1
  return 0
}

/** Reads the stored JSON. Never throws; anything unreadable gives an empty list. */
export function parseCrypt(
  raw: string | null,
  validateReport: ReportValidator<Omit<CaseReport, 'generatedAt'>>,
): CryptEntry[] {
  try {
    if (typeof raw !== 'string') return []
    const data: unknown = JSON.parse(raw)
    if (!isRec(data) || data.version !== 1 || !Array.isArray(data.entries)) return []
    const seen = new Set<string>()
    const out: CryptEntry[] = []
    for (const item of data.entries as unknown[]) {
      try {
        const entry = parseEntry(item, validateReport)
        if (!entry || seen.has(entry.id)) continue
        seen.add(entry.id)
        out.push(entry)
      } catch {
        // drop this entry only
      }
    }
    return out.sort(compareEntries)
  } catch {
    return []
  }
}

export function addEntry(
  entries: CryptEntry[],
  entry: CryptEntry,
): { ok: true; entries: CryptEntry[] } | { ok: false; reason: 'full' } {
  if (entries.length >= MAX_ENTRIES) return { ok: false, reason: 'full' }
  return { ok: true, entries: [entry, ...entries] }
}

export function removeEntry(entries: CryptEntry[], id: string): CryptEntry[] {
  return entries.filter((e) => e.id !== id)
}

function cleanNote(note: string): string {
  let text = note.replace(BAD_NOTE_CHARS_GLOBAL, '').trimEnd()
  if (text.length > NOTE_MAX) {
    text = text.slice(0, NOTE_MAX)
    const last = text.charCodeAt(text.length - 1)
    if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1)
    text = text.trimEnd()
  }
  return text
}

export function updateNote(entries: CryptEntry[], id: string, note: string): CryptEntry[] {
  const cleaned = cleanNote(note)
  return entries.map((e) => (e.id === id ? { ...e, note: cleaned } : e))
}

export function serializeCrypt(entries: CryptEntry[]): string {
  return JSON.stringify({ version: 1, entries })
}

export function buildCryptExport(entries: CryptEntry[], exportedAt: string): string {
  return JSON.stringify(
    { app: 'Exhume', kind: 'crypt-export', version: 1, exportedAt, entries },
    null,
    2,
  )
}
