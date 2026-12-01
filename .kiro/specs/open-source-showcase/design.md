# Design Document

## Overview

This design adds a project bar under the title, an optional star count and a footer line. All three are plain text and text links shown on every screen. The repository URL lives in one constant and every other project URL is derived from it. The change is two new source files for URLs and the star request, two new components, appended CSS, two render lines in `src/App.tsx`, and new tests. No new dependencies, no backend, no accounts, no logos.

**Decisions:**
- The star request is made at most once per page load. The promise is stored in a module variable, so concurrent and later calls share it. A failure is cached as `null` too, to protect the 60 requests per hour limit. There is no retry.
- A failure shows nothing. No error text and no placeholder.
- The bar and footer render in `App.tsx` outside every stage condition, so they show on all screens including a saved sample.
- Link names are `★ Star on GitHub`, `Contributing guide` and `Issues`. None is a button and none contains "exhume", so `getByRole('button', { name: /exhume/i })` and the saved-case rule "no button name contains exhume" are unaffected.

**Open question (not resolved):** `CONTRIBUTING.md` does not exist in the repository yet, so that link returns 404 until the owner adds it. The star count is one extra unauthenticated GitHub request per page load.

---

## Architecture

### Module Map

| File | Status | Purpose |
|---|---|---|
| `src/lib/project.ts` | create | Pure constants: `REPO_URL`, `CONTRIBUTING_URL`, `ISSUES_URL`, `REPO_API_URL`, `LICENSE_NAME`. Imports nothing |
| `src/github/stars.ts` | create | `getStarCount()` and test-only `resetStarCountCache()` |
| `src/ui/ProjectBar.tsx` | create | The bar with license text, star link and optional count |
| `src/ui/ProjectFooter.tsx` | create | The footer sentence and two links |
| `src/ui/theme.css` | modify | Append new rules only |
| `src/App.tsx` | modify | Two imports, `<ProjectBar />` after the `<h1>`, `<ProjectFooter />` as last child of `<main>` |
| `tests/project.test.ts`, `tests/stars.test.ts`, `tests/ProjectBar.test.tsx`, `tests/ProjectFooter.test.tsx` | create | Example tests |
| `tests/App.test.tsx` | modify | One mock line and an appended `describe` |

### Requirement-to-component map

| Requirement | Covered by |
|---|---|
| 1.1-1.5 | `project.ts`, `ProjectBar.tsx`, `App.tsx` |
| 2.1-2.5 | `stars.ts`, `ProjectBar.tsx` |
| 3.1-3.3 | `ProjectFooter.tsx`, `App.tsx` |
| 4.1-4.7 | `ProjectBar.tsx`, `ProjectFooter.tsx`, `App.tsx`, `theme.css` |
| 5.1-5.5 | whole design |

### Data Flow

```mermaid
flowchart TD
    A[ProjectBar mounts] --> B[getStarCount]
    B -->|first call| C[fetch REPO_API_URL once, promise cached]
    B -->|later calls| D[same cached promise]
    C --> E{2xx and integer stargazers_count >= 0}
    E -->|yes| F[number]
    E -->|no, any failure| G[null]
    F --> H[show star count]
    G --> I[show nothing]
```

---

## Components and Interfaces

### `src/lib/project.ts`

```typescript
export const REPO_URL = 'https://github.com/codergani/exhume'
export const CONTRIBUTING_URL = `${REPO_URL}/blob/main/CONTRIBUTING.md`
export const ISSUES_URL = `${REPO_URL}/issues`
export const REPO_API_URL = REPO_URL.replace('https://github.com/', 'https://api.github.com/repos/')
export const LICENSE_NAME = 'Apache-2.0'
```

### `src/github/stars.ts`

```typescript
export function getStarCount(): Promise<number | null>
/** Test-only: clears the cached promise. */
export function resetStarCountCache(): void
```

The first call starts one `fetch(REPO_API_URL, { headers: { Accept: 'application/vnd.github+json' } })` with no auth and stores the promise in a module variable. The promise resolves to `stargazers_count` only when the response is OK and the value is a non-negative integer (`Number.isInteger(n) && n >= 0`). A rejected fetch, non-2xx status, invalid JSON or any other value resolves to `null`. It never throws and never logs.

### `src/ui/ProjectBar.tsx`

```typescript
type Props = { loadStars?: () => Promise<number | null> }  // default getStarCount
```

Renders `<div className="project-bar">` with `<span>Open source · Apache-2.0</span>` (built from `LICENSE_NAME`), the link `★ Star on GitHub` to `REPO_URL`, and only when the count is a number `<span className="star-count" aria-label="<count> stars on GitHub">★ <count></span>`. State starts `null`. A `useEffect` loads once with an unmount guard and ignores a rejection. The bar is not a heading, not a button and has no animation.

### `src/ui/ProjectFooter.tsx`

`<footer className="project-footer">` with one `<p>` containing `Built with Kiro for Kiroween. Fork it, add a case file, open a PR.` followed by the links `Contributing guide` (`CONTRIBUTING_URL`) and `Issues` (`ISSUES_URL`).

All links carry `target="_blank"` and `rel="noopener noreferrer"`.

### `src/ui/theme.css`

Append `.project-bar`, `.project-bar a`, `.star-count`, `.project-footer` and `.project-footer a` using existing `--crypt-*` variables, with readable contrast and no animation. No existing rule changes.

### `src/App.tsx`

Render `<ProjectBar />` directly after `<h1>EXHUME</h1>` and before the tagline, and `<ProjectFooter />` as the last child of `<main>`, both outside every stage condition. Nothing else changes.

---

## Data Models

None. The star count is `number | null`. The GitHub response is read only for `stargazers_count`.

---

## Error Handling

Every star failure path (network error, 403, 429, 500, invalid JSON, wrong value type) ends as `null` and renders nothing. The failure is cached for the page load, so a rate-limited visitor causes no further requests. The rest of the page is unaffected.

---

## Testing Strategy

Property-based testing does not apply. The feature is constant strings, one cached network call and static UI. There is no input space where 100 iterations would find more than a few examples, so this spec has no Correctness Properties section and uses example tests only (Vitest).

- `tests/project.test.ts`: every URL derives from `REPO_URL` and equals the exact expected string.
- `tests/stars.test.ts`: `vi.stubGlobal('fetch', ...)` and `resetStarCountCache()` in `beforeEach`. Success returns the count. The URL and Accept header are exact and there is no Authorization header. 403, 429, 500, a rejected fetch, invalid JSON, and a missing, fractional or negative `stargazers_count` each return `null` without throwing. Two sequential calls and two concurrent calls make one fetch. A failure is cached.
- `tests/ProjectBar.test.tsx`: the text, link href, `target` and `rel`. With `loadStars` resolving 42 it shows `★ 42`. With `null` or a rejection there is no `.star-count` and no error text. No `img` or `svg`.
- `tests/ProjectFooter.test.tsx`: the exact sentence, both hrefs, `target` and `rel`.
- `tests/App.test.tsx`: add one line `vi.mock('../src/github/stars', () => ({ getStarCount: vi.fn(() => Promise.resolve(null)) }))`. The default sits inside the factory, so no `beforeEach` change is needed, and `vi.clearAllMocks` keeps the implementation. New tests reach the mock with `await import('../src/github/stars')` inside the test. They check the bar and footer in IDLE, after a RESULTS run, in ERROR_AI, in FALLBACK and while the saved sample is open. With the mock resolving 1234 they check `★ 1234`, and with `null` nothing shows. Every link with `target="_blank"` has `rel` containing `noopener noreferrer`, and the submit-button query `/exhume/i` still finds exactly one button.

**Existing-test impact (verified by reading the tests):** link assertions in `tests/App.test.tsx` are either by specific name (`/alice\/hello-world/`, `/original readme/i`) or scoped to the README region, and `tests/ReadmePanel.test.tsx` counts links inside the component only. The new links break nothing. If any existing assertion would break, implementation stops and reports instead of editing it.
