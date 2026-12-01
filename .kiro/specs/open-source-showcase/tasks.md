# Implementation Plan: open-source-showcase

## Overview

Add the project URL constants and the cached star request with tests (task 1), then the bar, footer, styles and wiring with tests (task 2), then a checkpoint (task 3). All tests are example tests; there is no property-based test in this spec.

Constraints for every task: no new dependencies, no backend, no accounts, no logos (no images, SVG or icon fonts). Do not modify `requirements.md` or `design.md` of this spec, and do not modify any file under `.kiro/specs/autopsy-core/`, `.kiro/specs/revival-extras/`, `.kiro/specs/readme-explainer/`, `.kiro/specs/readme-cleanup/` or `.kiro/specs/case-files/`. Files in `src/lib` import nothing from `src/ui`, `src/github` or `src/ai`.

## Tasks

- [x] 1. `src/lib/project.ts`, `src/github/stars.ts` and their tests
  - Create `src/lib/project.ts` (no imports) exporting `REPO_URL`, `CONTRIBUTING_URL`, `ISSUES_URL`, `REPO_API_URL` (derived with `replace`) and `LICENSE_NAME`
  - Create `src/github/stars.ts` exporting `getStarCount(): Promise<number | null>` and a test-only `resetStarCountCache()`. The first call starts one `fetch(REPO_API_URL, { headers: { Accept: 'application/vnd.github+json' } })` and stores the promise in a module variable; failures are cached as `null`; return only a non-negative integer `stargazers_count`; never throw, never log
  - Create `tests/project.test.ts`: every URL derives from `REPO_URL` and equals the exact expected string
  - Create `tests/stars.test.ts` with `vi.stubGlobal('fetch', ...)` and `resetStarCountCache()` in `beforeEach`: success returns the count; the URL is `https://api.github.com/repos/codergani/exhume` with the Accept header and no Authorization; 403, 429, 500, a rejected fetch, invalid JSON, and a missing, fractional or negative `stargazers_count` each return `null` and never throw; two sequential calls and two concurrent calls make exactly one fetch; a failure is also cached
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 5.1, 5.2_

- [x] 2. UI, styles and wiring in `src/App.tsx`, with tests
  - Create `src/ui/ProjectBar.tsx` (prop `loadStars` defaulting to `getStarCount`, loads once in `useEffect` with an unmount guard, state starts `null`) and `src/ui/ProjectFooter.tsx` as described in design.md; every link has `target="_blank"` and `rel="noopener noreferrer"`
  - Append the five rules to `src/ui/theme.css` using `--crypt-*` variables; alter no existing rule
  - In `src/App.tsx` add the two imports, render `<ProjectBar />` directly after `<h1>EXHUME</h1>` and `<ProjectFooter />` as the last child of `<main>`, both outside every stage condition; change nothing else
  - Create `tests/ProjectBar.test.tsx`: text `Open source · Apache-2.0`; link `★ Star on GitHub` href, `target="_blank"`, `rel` containing `noopener` and `noreferrer`; `loadStars` resolving 42 shows `★ 42`; resolving `null` or rejecting shows no `.star-count` and no error text; no `img` or `svg`
  - Create `tests/ProjectFooter.test.tsx`: exact sentence; both link hrefs, `target` and `rel`
  - In `tests/App.test.tsx` add the single line `vi.mock('../src/github/stars', () => ({ getStarCount: vi.fn(() => Promise.resolve(null)) }))` and append `describe('App open source showcase')`: bar and footer visible in IDLE, after a RESULTS run, in ERROR_AI, in FALLBACK and while the saved sample is open; with the mocked `getStarCount` resolving 1234 (via `await import('../src/github/stars')` inside the test) `★ 1234` shows, with `null` nothing shows; every link with `target="_blank"` has `rel` containing `noopener noreferrer`; the submit-button query `getByRole('button', { name: /exhume/i })` still finds exactly one button
  - If any existing assertion would break, stop and report instead of editing it
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 1.2, 1.3, 1.5, 2.3, 2.4, 3.1, 3.2, 3.3, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.3, 5.4, 5.5_

- [x] 3. Checkpoint - open source showcase is shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that the only edit to an existing test is the one approved mock line plus appended tests, that no other spec folder changed, that `package.json` has no new dependencies, that no `<img>` or `<svg>` was added, and that the built bundle contains `codergani/exhume` only through the derived constants
  - Report to the user that `CONTRIBUTING.md` does not exist yet, so the Contributing guide link returns 404 until it is added
  - _Requirements: 5.1, 5.3, 5.4, 5.5_

## Notes

- One existing-test edit is approved: the single `vi.mock('../src/github/stars', ...)` line in `tests/App.test.tsx`.
- This spec adds no property-based test.
- Open note: `CONTRIBUTING.md` does not exist in the repository yet, so its link 404s until the owner adds it.
- The star request is cached even on failure, so there is at most one GitHub request per page load.
- Each task references the requirements it satisfies for traceability.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] }
  ]
}
```
