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

- [x] 7. Checkpoint - crypt projects are shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that no other spec folder changed, that `package.json` has no new dependencies, that no `dangerouslySetInnerHTML` was added, that `runAutopsy` and `askAboutCrypt` are unchanged and that `src/lib/project.ts` is untouched
  - List every changed existing assertion in the final summary
  - Ask the user for a browser check (create a project, add two saved repos, ask, read the answer, download the ZIP, save as PDF, reload and see the saved answer)
  - _Requirements: 8.11, 9.3, 9.4, 9.6, 9.7, 9.9_

- [x] 8. Analysis module with `analyseForProject`
  - Create `src/ui/analysis.ts`: move `findForks`, `findReadme` and `findDepRot` (with `README_MISSING_MESSAGE`) from `src/App.tsx` unchanged, and import them back into `src/App.tsx`; remove only the moved code and the imports that become unused there; change nothing else in `App.tsx`
  - Add `analyseForProject(owner, repo, deps?)` with injectable `fetchRepoVitals`, `fetchForks`, `fetchDepRot`, `runAutopsy`, `now` and `newId`, merged lazily inside the function; ALIVE skips forks; `runAutopsy(vitals, depRot, forkSummary)` is called once with no README; any AI error gives `buildFallbackReport` and `aiFailed: true`; GitHub 404, rate limit and other failures give typed results with the lines of the design; the entry id is `url-` plus the generated id, `savedAt` is the clock time and `note` is `''`; the function never throws
  - Create `tests/analysis.test.ts` with injected dependencies and no `vi.mock`: valid DEAD repo gives the AI report and forks; ALIVE skips forks; quota, timeout and schema failures give the fallback report and `aiFailed: true`; 404, rate limit (valid and invalid reset date) and network failure give the typed failures and exact lines; failing forks or dependency steps do not fail the analysis; the function never rejects; the clock and id are deterministic; `runAutopsy` gets no README argument
  - Existing App tests must pass unchanged
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 10.3, 10.4, 10.5, 10.8, 10.9, 10.10, 10.11, 10.12, 10.17, 10.18, 10.19_

- [x] 9. Add-repo row, panel redesign, theme and tests
  - In `src/ui/ProjectsPanel.tsx` add the prop `analyse?` (default `analyseForProject`, resolved at call time), the Add_Repo_Row (`GitHub repo URL` input and `Add repo` button), the `exhuming owner/repo…` progress line, the failure and AI-fallback lines, the limit handling, the late-result guard with its own `addRef`, the snapshot through the existing `addRepo`, and the cleared input; do not write to the crypt
  - Redesign the layout as in the design: header row with `New project`, project cards with chips and `Open` and `Delete` (aria-labels keep the project name), open project header with `Edit` (name only) and `Close`, four numbered steps, member rows with Status_Badge, Readiness_Checklist above the Ask button, class `ask-disabled`, `no answer yet.` line, the `Take it with you` export row shown only with at least one repo, and the crypt-list secondary option with its empty-crypt line
  - Update `src/ui/theme.css`: cards, chips, steps, checklist, global disabled style with `--crypt-disabled-text` and `--crypt-disabled-bg`, 360 px rules, focus outlines kept
  - Update `tests/ProjectsPanel.test.tsx`: add by URL success, invalid URL, 404, rate limit, AI-failure fallback line, limit reached, duplicate tag after adding the same repo twice, late result ignored after closing the project, checklist states, `ask-disabled` class, export row hidden with zero repos, reload keeps a URL snapshot; change only the existing assertions that the redesign breaks and list each one (file, test name, old and new lookup)
  - Add to `tests/contrast.test.ts` a check that disabled button text is at least 3:1 on its background with the opacity applied
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 2.1, 2.2, 2.6, 3.4, 3.5, 8.1, 10.1, 10.2, 10.5, 10.6, 10.7, 10.13, 10.14, 10.15, 10.16, 10.20, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11, 11.12, 11.13, 11.14, 11.15, 11.16_

- [x] 10. App-level test for adding a repo by URL
  - Append to `tests/App.test.tsx` one test: with an empty crypt, create a project, open it, type a repo URL into `GitHub repo URL`, press `Add repo` using the file's existing mocks (`fetchRepoVitals`, `fetchForks`, the provider `runAutopsy` mock); the repo appears in the project and `runAutopsy` was called once
  - Add no new `vi.mock` line unless unavoidable; the dependency-rot module is not mocked in this file, so the skipped dependency path is accepted
  - Assert that exactly one button still matches `/exhume/i`
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 10.1, 10.3, 10.4, 10.5, 10.17, 9.5_

- [ ] 11. Checkpoint - add by URL and redesign are shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that no other spec folder changed, that `package.json` has no new dependencies, that no `dangerouslySetInnerHTML` was added, that `runAutopsy`, `askAboutCrypt` and `assessProject` are unchanged, that `src/lib/projects.ts` is unchanged and that the App main flow is unchanged
  - List every changed existing assertion in the final summary
  - Ask the user for a browser check: add a repo by URL in an empty crypt, see the card list and the four steps, see the disabled Ask button and checklist, and check the page at 360 px width for horizontal scrolling
  - _Requirements: 9.4, 9.6, 9.7, 9.9, 10.7, 10.17, 11.14_

- [x] 12. Separate Projects page with hash routing
  - Create `src/lib/route.ts` with `Route`, `parseRoute(hash)` and `routeHash(route)` as in the design; no I/O, no `window`, no imports from `src/ui`, `src/github` or `src/ai`
  - Create `tests/route.test.ts` with example tests only (no property test): `''`, `#`, `#/`, `#/projects`, `#/projects/`, `#/other` and a random string; `routeHash` for both routes; `parseRoute(routeHash(r)) === r`
  - In `src/App.tsx` keep the route in `useState` initialised from `window.location.hash`, add a `hashchange` listener removed on unmount, and render the home page or the projects page; the analysis state is not reset by navigation
  - In `src/ui/SiteHeader.tsx` make the title a link to `#/`, and add on the right the `Projects` link (`#/projects`), the `Add project` button and the GitHub icon; the title is a link and not a button; `Add project` navigates to `#/projects` and requests the new-project form through `newProjectRequested` and `onNewProjectHandled`, and no longer resets the analysis to IDLE
  - Projects page layout: header, a `Back to start` link (`#/`), `ProjectsPanel` with the crypt entries and `showNewButton` true, and the footer; no analysis form; on entering the page, focus moves to the `Projects` heading (`tabIndex` -1) with `preventScroll` under `prefers-reduced-motion`
  - Remove `ProjectsPanel` from the home page; the form, examples, My crypt, `AskCrypt` and the analysis flow stay unchanged
  - Update the affected tests and list every changed assertion (file, test name, old and new lookup): `tests/App.test.tsx` `describe('App projects')` and `describe('App site header')` navigate to `#/projects` before expecting Projects or the new-project form; the add-by-URL test from task 10 navigates first; `tests/SiteHeader.test.tsx` link count and title link; reset `window.location.hash` in `afterEach`; add `describe('App routing')` and header tests as in the design
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 9.5, 9.10, 9.11, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.11, 12.12, 12.13_

- [x] 13. Checkpoint - Projects page is shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that no other spec folder changed, that `package.json` has no new dependencies, that no `dangerouslySetInnerHTML` was added, that `runAutopsy`, `askAboutCrypt` and `assessProject` are unchanged, that `src/lib/projects.ts` and `src/appState.ts` are unchanged and that the analysis flow is unchanged
  - List every changed existing assertion in the final summary
  - Ask the user for a browser check: the header `Projects` link opens the projects page, `Add project` opens the new-project form on the projects page, the browser Back button and `Back to start` return to the home page with the analysis result kept, and the page at 360 px width has no horizontal scrolling
  - _Requirements: 9.4, 9.6, 9.7, 9.9, 11.14, 12.5, 12.11_

## Notes

- Tasks 8 to 11 extend this spec after a browser check (Requirements 10 and 11). Tasks 1 to 7 keep their status.
- Tasks 12 and 13 move Projects onto their own page with hash routing (Requirement 12).
- The pure module is `src/lib/projects.ts` (plural). `src/lib/project.ts` holds the showcase constants and is not touched.
- `ProjectsPanel` owns all Project state. For tasks 1 to 11, `App.tsx` changes by one import and one line. From task 12, `App.tsx` also holds the route state, the `hashchange` listener and the two page layouts.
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
    { "id": 4, "tasks": ["7"] },
    { "id": 5, "tasks": ["8"] },
    { "id": 6, "tasks": ["9"] },
    { "id": 7, "tasks": ["10"] },
    { "id": 8, "tasks": ["11"] },
    { "id": 9, "tasks": ["12"] },
    { "id": 10, "tasks": ["13"] }
  ]
}
```
