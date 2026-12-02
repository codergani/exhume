# Implementation Plan: crypt-projects

## Overview

The pure projects module with tests and the one round-trip property (task 1), then in parallel the ZIP writer with the export builder (task 2), the reply schema with `assessProject` (task 3) and the storage wrapper (task 4), then the panel with theme and print rules (task 5), App wiring (task 6) and a checkpoint (task 7). Exactly one property-based test is added: the Project_Store round trip. Every other test is an example test.

Constraints for every task: no new dependencies, no backend, no `dangerouslySetInnerHTML`, no change to `runAutopsy`, `askAboutCrypt`, `src/lib/project.ts`, `src/appState.ts`, the crypt format or `buildCryptExport`, and no change to any other spec folder. Do not modify `requirements.md` or `design.md` of this spec. Files in `src/lib` import nothing from `src/ui`, `src/github` or `src/ai`.

## Tasks

- [x] 1. Pure projects module, tests and round-trip property
  - Create `src/lib/projects.ts` as in the design: constants, types, `cleanName`, `cleanIdea`, `cleanQuestion`, `createProject`, `updateProject`, `removeProject`, `sortProjects`, `canCreateProject`, `addRepo`, `removeRepo`, `canAddRepo`, `offerableEntries`, `duplicateCounts`, `labelRepos`, `canAsk`, `buildProjectPayload`, `matchProjectReply`, `hasLinkLikeCheckOut`, `formatAssessment`, `withLastAnswer`, `isStale`, `slugify`, `serializeProjects`, `parseProjects`; import only types from `./crypt` and `./caseFile`, and `buildForkSummary` from `./forks`; no I/O, clock or randomness
  - Create `tests/projects.test.ts` with example tests: cleaning rules and the surrogate-pair cut; create/update/remove/sort including the full and invalid cases; `addRepo` copy, duplicate and full cases, `removeRepo`, `offerableEntries` including the same-repo-different-save case, `duplicateCounts`; `labelRepos` with duplicates in mixed case; `canAsk`; payload keys, no ids, no URLs, empty note, skipped forks as `unavailable`, determinism; `matchProjectReply` exact set in any order and case, missing, extra and repeated labels; `hasLinkLikeCheckOut`; `formatAssessment` exact lines, empty sections, empty repos, no double blank lines; `withLastAnswer` and `isStale`; `slugify`; `parseProjects` for every invalid shape, dropped projects, dropped repos, repeated ids, over-limit counts and an invalid `lastAnswer`
  - Create `tests/projects.pbt.test.ts` with the single fast-check property: for any Project list, including the empty list, `parseProjects(serializeProjects(list), validator)` deeply equals the list (**Property 18: The Project_Store round-trips**, **Validates: Requirements 8.13, 8.14**)
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.3, 2.5, 2.7, 2.8, 2.9, 2.12, 2.13, 3.4, 3.5, 3.6, 3.7, 4.2, 4.3, 4.4, 4.8, 4.9, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.6, 6.10, 6.11, 6.13, 7.6, 7.7, 7.8, 7.9, 7.10, 8.2, 8.13, 8.14, 8.15, 9.1_

- [x] 2. ZIP writer and project export builder
  - Create `src/lib/zip.ts` with `ZipFile` and `buildZip(files, dosDate, dosTime)`: store method, CRC-32 table built once at module load, UTF-8 contents, local headers, central directory and end record, deterministic output
  - Add `buildProjectExportFiles(project, formattedAnswer)` to `src/lib/projects.ts`: `project.json`, `answer.txt` (answer, blank line, Disclaimer, or the single no-answer line) and `repos/NN-owner-repo.txt` per repo with sanitised lowercase names
  - Create `tests/zip.test.ts` with a test-only ZIP reader in the test file that parses the archive back into names, contents and stored CRC-32: examples with an empty content, a non-ASCII content and a `repos/` folder name; CRC-32 equals the CRC-32 of the content; same input gives identical bytes
  - Create `tests/projectExport.test.ts`: file list and order, `project.json` equals the one-project serialization, `answer.txt` with and without an answer, per-repo file names and contents, name sanitisation, duplicate repos get distinct file names through their position number
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 8.4, 8.5, 8.6, 8.7, 8.8, 8.16, 9.2_

- [x] 3. Reply schema and `assessProject`
  - Create `src/ai/projectSchema.ts` with `projectReplySchema` as in the design
  - In `src/ai/provider.ts` add `PROJECT_INSTRUCTION` and `export async function assessProject(payload)`: one `generateWithBackoff` call, then `parseJsonReply`, `projectReplySchema.safeParse`, `hasLinkLikeCheckOut` and `matchProjectReply` against `payload.repos.map(r => r.repo)`; every failure after the request throws `AutopsyAiError('the oracle answered in riddles')` with no retry; the idea, question and notes never appear in error messages or logs; leave `runAutopsy` and `askAboutCrypt` unchanged
  - Append tests to `tests/provider.test.ts` using the existing Firebase mocks, without changing existing tests: instruction wording (untrusted data, no browsing, `checkOut` never links); prompt equals the serialised payload; one `generateContent` call on a valid reply and the matched, reordered Assessment returned; invalid JSON, schema mismatch, a repo label mismatch and a link-like `checkOut` item each throw the riddles error after exactly one call; per-day 429 sets `quotaExhausted`; a timeout is retried once then throws; the idea, question and note text never appear in an error message
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 4.1, 4.5, 4.6, 4.7, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 9.3_

- [x] 4. Project storage wrapper
  - Create `src/ui/projectStorage.ts` with `readProjects`, `writeProjects`, `newProjectId` and `newRepoId`: every `localStorage` access in try/catch, key `exhume.projects.v1`, `available` flag, report validator reused from `src/ai/schema.ts` as `cryptStorage.ts` does, `crypto.randomUUID()` with a counter fallback
  - Create `tests/projectStorage.test.ts`: empty and missing storage, a valid round trip through the wrapper, invalid JSON left unchanged in storage, a throwing `getItem` gives `available: false` and an empty list, a throwing `setItem` returns `false`, unavailable `localStorage` itself, ids are unique
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 7.4, 7.5, 7.6, 7.11, 9.6_

- [x] 5. Projects panel, theme and print rules
  - Create `src/ui/ProjectsPanel.tsx` as in the design: section with heading `Projects`, `New project` form, sorted list with the repo count line, open-project view with the repo list, `duplicate` tags and count lines, `Add repos from your crypt` fieldset, `Your idea` and `Your question (optional)` textareas with `n/1000` and `n/300` counts, `Ask the crypt about this project` with its gate and thinking lines, the plain-text `<pre className="project-answer">` with the Disclaimer directly under it, the stale line and the `answered YYYY-MM-DD` line, one failure line per error kind, `Download project (.zip)` and `Save as PDF`; a request id ref discards late answers; the `ask` prop is resolved at call time as `ask ?? assessProject`; no ARIA `alert`; no button name matches `/exhume/i`
  - Add `.projects`, `.project-answer`, `.project-error` and related rules to `src/ui/theme.css` using existing theme variables, with a visible focus style, and a `@media print` block keyed on `printing-project` and `print-project` that shows only the Name, Idea, repo list and answer with its Disclaimer and hides everything else
  - Create `tests/ProjectsPanel.test.tsx` with an injected `ask`, a mocked download helper and a mocked `window.print`, clearing localStorage before and after each test: panel and `New project` shown with an empty crypt; create, edit and delete; the limit line at 10 projects; add and remove repos, the 10-repo limit line, the empty-offer line, the same-source entry not offered, the same repo saved again offered, `duplicate` tag and count line; ask gate and its line; character counts; success shows the answer, the Disclaimer directly under it and stores the Last_Answer; the stale line appears and disappears; a restored answer makes no `ask` call; quota, timeout and riddles each show their single line; a late answer is discarded after a project, idea or question change; HTML-looking text renders literally; unavailable and failing storage lines; ZIP download called once with name `exhume-project-<slug>.zip`, MIME `application/zip` and no `fetch`; `Save as PDF` calls `window.print` once with the print class set and no `fetch`; no button name matches `/exhume/i`; no `role="alert"`
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 1.2, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.14, 3.1, 3.2, 3.3, 3.4, 3.5, 3.8, 3.9, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 7.1, 7.2, 7.3, 7.4, 7.5, 7.11, 8.1, 8.2, 8.3, 8.9, 8.10, 8.12, 9.5, 9.8, 9.10, 9.11_

- [x] 6. App wiring and App tests
  - In `src/App.tsx` add the import and render `<ProjectsPanel crypt={crypt.entries} />` in IDLE directly after `<AskCrypt>`; change nothing else
  - Append `describe('App projects')` to `tests/App.test.tsx`, clearing localStorage before and after each test and making no AI call: the Projects panel is visible in IDLE with an empty crypt; exactly one button matches `/exhume/i`; no new button matches `/export/i` in IDLE with an empty crypt; list any existing assertion that had to change and change only that assertion
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 9.5, 9.7, 9.10, 9.11_

- [-] 7. Checkpoint - crypt projects are shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that no other spec folder changed, that `package.json` has no new dependencies, that no `dangerouslySetInnerHTML` was added, that `runAutopsy` and `askAboutCrypt` are unchanged and that `src/lib/project.ts` is untouched
  - List every changed existing assertion in the final summary
  - Ask the user for a browser check (create a project, add two saved repos, ask, read the answer, download the ZIP, save as PDF, reload and see the saved answer)
  - _Requirements: 8.11, 9.3, 9.4, 9.6, 9.7, 9.9_

## Notes

- The pure module is `src/lib/projects.ts` (plural). `src/lib/project.ts` holds the showcase constants and is not touched.
- `ProjectsPanel` owns all Project state, so `App.tsx` changes by one import and one line.
- App tests mock the provider with `runAutopsy` only, so they must not press `Ask the crypt about this project`.
- This spec adds exactly one property-based test, the Project_Store round trip. The ZIP writer is covered by example tests.
- Each task references the requirements it satisfies for traceability.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2", "3", "4"] },
    { "id": 2, "tasks": ["5"] },
    { "id": 3, "tasks": ["6"] },
    { "id": 4, "tasks": ["7"] }
  ]
}
```
