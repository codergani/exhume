# Design Document

## Overview

"My crypt" keeps up to 20 saved reports in the browser's localStorage under the single key `exhume.crypt.v1`. A pure module `src/lib/crypt.ts` parses, adds, removes and serialises entries. An impure wrapper `src/ui/cryptStorage.ts` is the only code that touches `localStorage`. Three small components (`SaveToCrypt`, `CryptList`, `CryptLabel`) and wiring in `src/App.tsx` complete the feature. No backend, no auth, no new dependency, no import.

**Decisions:**
- Storage key `exhume.crypt.v1`; stored value `{ "version": 1, "entries": [...] }`.
- **Assumption:** "forks summary" means the `ForkResult` shown on screen. The ForksPanel needs fork links, and the AI-payload `ForkSummary` has none. An `unavailable` `ForkResult` is saved as `skipped`.
- README and dependency-rot data are NOT stored. An opened entry shows no README panel, and its dependency rot is a skipped report with the reason `saved in your crypt; not measured`.
- Opening an entry copies the `handleOpenCase` pattern: no network or AI call, caches untouched. It sets a `cryptView` flag so the Crypt_Label shows and the Save_Control is hidden.
- `CryptLabel` has no ARIA role because existing tests use `getByRole('note')` for the Sample label and `queryByRole('note')` to assert it is absent.
- `downloadTextFile` gains an optional MIME argument with the old value as default, so existing callers and tests do not change.
- Plain text only: stored values render as React text nodes. No `dangerouslySetInnerHTML`.
- Validation helpers in `caseFile.ts` are private. The Crypt_Module reuses its exported types (`CaseVitals`, `CaseReport`, `ReportValidator`) and the `ForkResult` type from `forks.ts`, and keeps its own small private checks (name, ISO date, count). This avoids editing `caseFile.ts`.
- jsdom keeps localStorage across tests in a file, so the new App tests clear `localStorage` in `beforeEach` and `afterEach`.

---

## Architecture

### Module Map

| File | Status | Purpose |
|---|---|---|
| `src/lib/crypt.ts` | create | Pure parse, add, remove, updateNote, serialize, export |
| `src/ui/cryptStorage.ts` | create | `readCrypt`, `writeCrypt`, `newEntryId` (only localStorage access) |
| `src/ui/download.ts` | modify | Optional MIME argument |
| `src/ui/SaveToCrypt.tsx` | create | Note input, save button, status lines |
| `src/ui/CryptList.tsx` | create | Start-screen list, edit, delete, export |
| `src/ui/CryptLabel.tsx` | create | `saved in your crypt` label, no role |
| `src/ui/theme.css` | modify | `.crypt`, `.crypt-note-line`, `.crypt-label` rules |
| `src/App.tsx` | modify | State, handlers, rendering |
| `tests/crypt.test.ts`, `tests/cryptStorage.test.ts`, `tests/SaveToCrypt.test.tsx`, `tests/CryptList.test.tsx`, `tests/CryptLabel.test.tsx` | create | New tests |
| `tests/download.test.ts`, `tests/App.test.tsx` | modify | Appended tests only |

### Requirement-to-component map

| Requirement | Covered by |
|---|---|
| 1.1-1.6 | `SaveToCrypt.tsx`, `App.tsx`, `crypt.ts` |
| 2.1-2.9 | `CryptList.tsx`, `CryptLabel.tsx`, `App.tsx`, `crypt.ts` |
| 3.1-3.5 | `CryptList.tsx`, `crypt.ts`, `download.ts`, `App.tsx` |
| 4.1-4.3 | `crypt.ts`, `SaveToCrypt.tsx` |
| 5.1-5.8 | `cryptStorage.ts`, `crypt.ts`, `CryptList.tsx`, `SaveToCrypt.tsx` |
| 6.1-6.6 | whole design |

```mermaid
flowchart TD
    A[App first render] --> B[readCrypt]
    B --> C[parseCrypt with autopsyReportSchema]
    C --> D[crypt state, newest first]
    E[Save to my crypt] --> F[addEntry]
    F -->|full| G[full line, nothing saved]
    F -->|ok| H[writeCrypt]
    H -->|false| I[storage line, report stays]
    H -->|true| J[update crypt state]
    K[Open entry] --> L[RESULTS from stored data, no fetch, no AI]
```

---

## Components and Interfaces

### `src/lib/crypt.ts`

```typescript
import type { CaseVitals, CaseReport, ReportValidator } from './caseFile'
import type { ForkResult } from './forks'

export const CRYPT_KEY = 'exhume.crypt.v1'
export const MAX_ENTRIES = 20
export const NOTE_MAX = 300

export interface CryptEntry {
  id: string            // ^[A-Za-z0-9-]{1,64}$
  owner: string         // ^[A-Za-z0-9._-]{1,100}$
  repo: string          // same pattern
  savedAt: string       // strict ISO date
  note: string          // <= 300 chars, no control chars except \n
  vitals: CaseVitals
  forks: Extract<ForkResult, { status: 'available' | 'skipped' }> // living <= 3, htmlUrl starts https://github.com/
  report: CaseReport    // causeOfDeath, severity, steps, generatedAt, optional recommendation, overview
}

export function parseCrypt(
  raw: string | null,
  validateReport: ReportValidator<Omit<CaseReport, 'generatedAt'>>,
): CryptEntry[]

export function addEntry(
  entries: CryptEntry[],
  entry: CryptEntry,
): { ok: true; entries: CryptEntry[] } | { ok: false; reason: 'full' }

export function removeEntry(entries: CryptEntry[], id: string): CryptEntry[]
export function updateNote(entries: CryptEntry[], id: string, note: string): CryptEntry[]
export function serializeCrypt(entries: CryptEntry[]): string
export function buildCryptExport(entries: CryptEntry[], exportedAt: string): string
```

- `parseCrypt` never throws. Null, invalid JSON, a non-object, or a version other than 1 gives `[]`. Each entry is validated on its own; invalid entries are dropped. The report goes through the injected validator and `generatedAt` is checked as a strict ISO date. Duplicate ids keep the first. The result is sorted newest first by `savedAt`, ties by id.
- `addEntry` returns `full` when `entries.length >= MAX_ENTRIES`; otherwise a new array with the new entry first. The input is not mutated.
- `updateNote` removes control characters other than `\n`, trims trailing whitespace, then cuts to `NOTE_MAX` characters without splitting a surrogate pair. An unknown id returns the entries unchanged.
- `serializeCrypt` returns `JSON.stringify({ version: 1, entries })`. `buildCryptExport` returns pretty JSON `{ "app": "Exhume", "kind": "crypt-export", "version": 1, "exportedAt", "entries" }`.
- All functions are pure: ids and dates are passed in.

### `src/ui/cryptStorage.ts`

```typescript
export function readCrypt(): { entries: CryptEntry[]; available: boolean }
export function writeCrypt(entries: CryptEntry[]): boolean
export function newEntryId(): string // crypto.randomUUID() when present, else timestamp plus counter
```

Every access, including the `window.localStorage` property read, is in try/catch. Failure returns `available: false` or `false`. Nothing is logged. `readCrypt` passes `autopsyReportSchema` from `src/ai/schema.ts` to `parseCrypt`.

### `src/ui/download.ts`

`downloadTextFile(filename, content, mime = 'text/markdown;charset=utf-8')`. The crypt export passes `application/json;charset=utf-8` and the filename `exhume-crypt.json`.

### `src/ui/SaveToCrypt.tsx`

Props: `onSave(note): 'saved' | 'full' | 'storage'`. Renders `<label>Note (optional)</label>` with an input (`maxLength={300}`) and the button `Save to my crypt`. After `saved` the button is disabled and one `<p className="crypt-note-line">` shows `laid to rest in your crypt.`. `full` shows `your crypt is full (20 of 20). delete an entry first.`. `storage` shows `this browser will not keep a crypt; the report is still here.`. Only one line shows at a time.

### `src/ui/CryptList.tsx`

Props: `entries`, `available`, `onOpen(entry)`, `onUpdateNote(id, note)`, `onDelete(id)`, `onExport()`.
- No entries and storage available: renders nothing.
- Storage unavailable: renders only `this browser will not keep a crypt; the app still works.`.
- Otherwise `<section className="crypt" aria-labelledby="crypt-title">` with `<h2 id="crypt-title">My crypt</h2>`, the line `stored in this browser only`, a `<ul>` newest first, and the button `Export my crypt`. Each `<li>` has an open button `owner/repo · saved YYYY-MM-DD`, the Note as plain text when not empty, `Edit note` (`aria-label="Edit note owner/repo"`; toggles a `<textarea maxLength={300}>` with `Save note` and `Cancel`) and `Delete` (`aria-label="Delete owner/repo"`; immediate, no dialog).
- No button name contains "exhume".

### `src/ui/CryptLabel.tsx`

`<p className="crypt-label">saved in your crypt · YYYY-MM-DD, not live data</p>`. No ARIA role.

### `src/App.tsx`

- State: `crypt: CryptEntry[]` and `cryptAvailable: boolean` from `readCrypt()` in a `useState` initializer; `cryptView: { savedAt: string } | null`. No `AppState` change.
- `handleSaveToCrypt(note)`: builds an entry from `exportRepo`, `state.vitals`, the shown `forkResult` (`unavailable` becomes `skipped`), `state.report`, `newEntryId()` and `new Date().toISOString()`. It calls `addEntry`; on `full` it returns `'full'`. Otherwise it calls `writeCrypt`; on `false` it returns `'storage'` and keeps the in-memory list unchanged; on success it updates `crypt` and returns `'saved'`. The note is cleaned with `updateNote` rules by building the entry with an empty note and calling `updateNote` on the result list.
- `handleOpenCryptEntry(e)`: like `handleOpenCase`: increments `runRef`, clears the input error and resting line, sets forks, sets `readmeResult` to null, sets `exportRepo`, sets `cryptView`, and sets RESULTS with the stored vitals, a skipped depRot (`saved in your crypt; not measured`) and the report. No network or AI call; caches untouched.
- `handleUpdateNote` and `handleDelete` apply `updateNote` or `removeEntry`, call `writeCrypt` and update state when the write succeeds. `handleExport` calls `downloadTextFile('exhume-crypt.json', buildCryptExport(crypt, new Date().toISOString()), 'application/json;charset=utf-8')`.
- `handleReset` and `handleSubmit` clear `cryptView`.
- Rendering: `<CryptList>` in IDLE after the ExampleRow; `<CryptLabel>` above VitalsPanel when `cryptView` is set; `<SaveToCrypt>` in RESULTS and FALLBACK only when `sample` is null and `cryptView` is null, after the ExportButtons. Progress lines stay hidden for crypt entries, as for samples.

---

## Data Models

Stored value: `{ "version": 1, "entries": CryptEntry[] }`. Export file: `{ "app": "Exhume", "kind": "crypt-export", "version": 1, "exportedAt": string, "entries": CryptEntry[] }`. `CryptEntry` is defined above. Limits: 20 entries, Note 300 characters, at most 3 living forks per entry.

---

## Error Handling

| Situation | Behaviour |
|---|---|
| `window.localStorage` access throws | `readCrypt` returns `available: false`; list shows `this browser will not keep a crypt; the app still works.`; analysis works |
| `setItem` throws (quota or blocked) | `writeCrypt` returns `false`; Save_Control shows `this browser will not keep a crypt; the report is still here.` |
| Stored value null, invalid JSON, wrong shape or version | `parseCrypt` returns `[]` |
| One bad entry among good ones | That entry is dropped, others kept |
| Crypt full | `addEntry` returns `full`; Save_Control shows the full line; nothing saved |
| Failed write on note edit or delete | In-memory list stays as it was; no message beyond the existing lines |

Nothing is logged and nothing throws into React.

---

## Testing Strategy

Property-based testing is not used. The behaviour is a small set of fixed rules over entry lists and the rest is UI and storage wiring, so example tests (Vitest, Testing Library) are enough and keep the spec small.

- `tests/crypt.test.ts`: parse of null, invalid JSON, wrong version, an array, mixed valid and invalid entries, duplicate ids, a bad fork URL, a note over 300, a report with 2 steps, a bad `generatedAt`; newest-first order; add, cap at 20 returns `full` and leaves entries unchanged, add does not mutate; remove; `updateNote` trims, caps at 300 without splitting a surrogate pair, strips control characters, unknown id unchanged; serialize round-trips through parse; export JSON shape; determinism.
- `tests/cryptStorage.test.ts`: a stubbed throwing `localStorage` getter, `setItem` throwing a quota error, a corrupt stored value, and a write then read round trip.
- `tests/SaveToCrypt.test.tsx`, `tests/CryptList.test.tsx` (note edit, delete, export callback, newest first, hidden when empty, unavailable line, no `/exhume/i` button), `tests/CryptLabel.test.tsx` (no role).
- `tests/download.test.ts`: one appended test for the MIME argument.
- `tests/App.test.tsx`: appended `describe('App my crypt')` covering save from RESULTS and FALLBACK, none on samples, open entry (label, vitals, report, no README panel, no `fetchRepoVitals`, `fetchForks`, `fetchReadme` or `runAutopsy` call), note edit persisting after re-render, delete, export triggering one download, the 21st save showing the full line, storage unavailable with analysis still working, a corrupt stored value ignored, and exactly one `/exhume/i` button in IDLE with entries present. `localStorage` is cleared in `beforeEach` and `afterEach`.

**Existing-test impact (analysed):** `getByRole('note')` lookups are unaffected because CryptLabel has no role. `queryByRole('button', { name: /export/i })` in IDLE still finds nothing because the list is hidden when the crypt is empty. Filters for `/exhume/i` are unaffected because no new name contains it. Expected changed assertions: none. Any change must be listed in the final summary.
