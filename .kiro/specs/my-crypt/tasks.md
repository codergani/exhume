# Implementation Plan: my-crypt

## Overview

The pure crypt module with tests (task 1), the storage wrapper, download MIME argument and three components with tests (task 2), the App wiring with App tests (task 3), then a checkpoint (task 4). All tests are example tests; there is no property-based test in this spec.

Constraints for every task: no new dependencies, no backend, no `dangerouslySetInnerHTML`, no change to `src/appState.ts` or any other spec folder. Do not modify `requirements.md` or `design.md` of this spec.

## Tasks

- [x] 1. Pure crypt module and tests
  - Create `src/lib/crypt.ts` with `CRYPT_KEY = 'exhume.crypt.v1'`, `MAX_ENTRIES = 20`, `NOTE_MAX = 300`, `CryptEntry`, `parseCrypt`, `addEntry`, `removeEntry`, `updateNote`, `serializeCrypt` and `buildCryptExport` as in the design; import only types from `./caseFile` and `./forks`; no I/O, clock or randomness
  - Create `tests/crypt.test.ts` with example tests: parse of null, invalid JSON, wrong version, an array, mixed valid and invalid entries, duplicate ids, a bad fork URL, a note over 300, a report with 2 steps, a bad `generatedAt`; newest-first order; add, cap at 20 returns `full` and leaves entries unchanged, add does not mutate; remove; `updateNote` trims, caps at 300 without splitting a surrogate pair, strips control characters, unknown id unchanged; serialize round-trips through parse; export JSON shape; determinism
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.5, 1.6, 2.6, 3.2, 4.1, 4.3, 5.4, 5.5, 5.6, 5.7, 5.8, 6.1_

- [x] 2. Storage wrapper, download MIME argument and components
  - Create `src/ui/cryptStorage.ts` with `readCrypt`, `writeCrypt` and `newEntryId`; every localStorage access in try/catch; nothing logged; `readCrypt` passes `autopsyReportSchema`
  - In `src/ui/download.ts` add the optional `mime` argument with default `text/markdown;charset=utf-8`
  - Create `src/ui/SaveToCrypt.tsx`, `src/ui/CryptList.tsx` and `src/ui/CryptLabel.tsx` as in the design (plain text only, no ARIA role on the label, no button name containing "exhume")
  - Add `.crypt`, `.crypt-note-line` and `.crypt-label` rules to `src/ui/theme.css` using existing `--crypt-*` variables, with a visible focus style for the new buttons and textarea
  - Create `tests/cryptStorage.test.ts`: a stubbed throwing `localStorage` getter, `setItem` throwing a quota error, a corrupt stored value, and a write then read round trip
  - Create `tests/SaveToCrypt.test.tsx`, `tests/CryptList.test.tsx` (note edit, delete, export callback, newest first, hidden when empty, unavailable line, no `/exhume/i` button) and `tests/CryptLabel.test.tsx`
  - Append one test to `tests/download.test.ts` for the MIME argument without changing existing tests
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 1.4, 2.1, 2.2, 2.3, 2.5, 2.9, 3.1, 3.5, 4.2, 5.1, 5.2, 5.3, 6.2, 6.3, 6.4_

- [x] 3. App wiring and App tests
  - In `src/App.tsx` add `crypt`, `cryptAvailable` (from `readCrypt()` in a `useState` initializer) and `cryptView` state; add `handleSaveToCrypt`, `handleOpenCryptEntry`, note update, delete and export handlers as in the design; clear `cryptView` in `handleReset` and `handleSubmit`
  - Render `CryptList` in IDLE after the ExampleRow, `CryptLabel` above VitalsPanel when `cryptView` is set, and `SaveToCrypt` in RESULTS and FALLBACK only when `sample` and `cryptView` are null, after the ExportButtons; keep progress lines hidden for crypt entries
  - Append `describe('App my crypt')` to `tests/App.test.tsx`, clearing `localStorage` in `beforeEach` and `afterEach`: save from RESULTS and FALLBACK; no save control on samples; open entry shows the label, vitals, report, no README panel and makes no `fetchRepoVitals`, `fetchForks`, `fetchReadme` or `runAutopsy` call; edited note persists after re-render; delete removes; export triggers one download; the 21st save shows the full line and does nothing; storage unavailable shows the line and analysis still works; a corrupt stored value is ignored; exactly one button matches `/exhume/i` in IDLE with entries present
  - List any changed existing assertion for the final summary
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.4, 2.6, 2.7, 2.8, 3.2, 3.3, 3.4, 4.2, 5.2, 5.3, 6.2, 6.3, 6.6_

- [-] 4. Checkpoint - my crypt is shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that no other spec folder changed, that `package.json` has no new dependencies, and that no `dangerouslySetInnerHTML` was added
  - List every changed existing assertion in the final summary
  - Ask the user for a browser check (save, reopen, edit note, delete, export, and a private window with storage blocked)
  - _Requirements: 6.4, 6.5, 6.6_

## Notes

- Forks are stored as the `ForkResult` shown on screen (`unavailable` becomes `skipped`); README and dependency-rot data are not stored.
- There is no import, no account and no backend.
- This spec adds no property-based test.
- Each task references the requirements it satisfies for traceability.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] }
  ]
}
```
