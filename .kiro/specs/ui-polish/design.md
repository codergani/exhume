# Design Document

## Overview

This design changes presentation only: a start screen with a value proposition and an example row, collapsed progress after results, a larger coloured status badge with formatted numbers, an elapsed-seconds counter while consulting, CSS-only report styling, a 360 px layout and visible focus styles. Only `src/ui/*` (including `theme.css`) and layout JSX in `src/App.tsx` change. No logic, state machine, schema, provider, `src/lib/*` or `src/github/*` change. No new dependency, image or font.

**Decisions:**
- The live example reuses the existing form. `App.tsx` holds a form ref. The example click calls `flushSync(() => setUrl(LIVE_EXAMPLE_URL))` (from `react-dom`, already a dependency) and then `formRef.current?.requestSubmit()`. `handleSubmit` is unchanged, so no logic changes.
- The Live_Example_URL lives once in `src/ui/examples.ts`. The button label `magenta/magenta · live analysis` is derived from it. No example name contains "exhume".
- Progress collapse wraps the same `TerminalOutput` in a closed `<details>`. The text stays in the DOM, so assertions such as `getByText(/consulting the spirits/)` after results should still pass.
- Number formatting uses `n.toLocaleString('en-US')` for determinism. Only VitalsPanel numbers change (open issues, stars, months since push). Fork stars and the project star count are unchanged.
- A number that changes once a second is not motion, so reduced-motion behaviour is unchanged.

**Limitation (item not delivered):** `TerminalOutput` renders all report lines as one text node in a `<pre>`. Headings, a severity chip and numbered step blocks would need one element per line, which changes how `TerminalOutput` renders text. That is outside the scope rule, so report styling is CSS-only.

**Open question:** approve a per-line `TerminalOutput` (typewriter per line) to deliver headings, severity chip and step blocks?

---

## Architecture

### Module Map

| File | Status | Purpose |
|---|---|---|
| `src/ui/examples.ts` | create | `LIVE_EXAMPLE_URL` and derived label |
| `src/ui/ExampleRow.tsx` | create | Examples section with live button and `CaseFileList` |
| `src/ui/useElapsedSeconds.ts` | create | Elapsed seconds hook |
| `src/ui/lines.ts` | modify | `progressLines(stage, depRotLine, elapsedSeconds?)` |
| `src/ui/VitalsPanel.tsx` | modify | Badge class and number formatting |
| `src/ui/CaseFileList.tsx` | modify only if needed | Heading may become `h3` if no assertion depends on its level |
| `src/ui/theme.css` | modify | Badge colours, report, responsive, focus, `summary` |
| `src/App.tsx` | modify | Layout JSX only: tagline, form ref, ExampleRow, collapse, hook call |
| `tests/contrast.test.ts`, `tests/ExampleRow.test.tsx`, `tests/useElapsedSeconds.test.tsx` | create | New tests |
| `tests/VitalsPanel.test.tsx`, `tests/lines.test.ts`, `tests/App.test.tsx` | modify | Appended tests, listed assertion changes only |

### Requirement-to-component map

| Requirement | Covered by |
|---|---|
| 1.1-1.5 | `examples.ts`, `ExampleRow.tsx`, `App.tsx` |
| 2.1-2.4 | `App.tsx`, `theme.css` |
| 3.1-3.3 | `VitalsPanel.tsx`, `theme.css` |
| 4.1-4.5 | `useElapsedSeconds.ts`, `lines.ts`, `App.tsx` |
| 5.1-5.2 | `theme.css` |
| 6.1-6.6 | `theme.css`, `tests/contrast.test.ts` |
| 7.1-7.4 | whole design |

```mermaid
flowchart TD
    A[Click live example] --> B[flushSync setUrl LIVE_EXAMPLE_URL]
    B --> C[formRef.requestSubmit]
    C --> D[existing handleSubmit]
    D --> E[fetchRepoVitals magenta, magenta]
```

---

## Components and Interfaces

### `src/ui/examples.ts`

```typescript
export const LIVE_EXAMPLE_URL = 'https://github.com/magenta/magenta'
export const LIVE_EXAMPLE_LABEL = 'magenta/magenta · live analysis' // derived from the URL path
```

### `src/ui/ExampleRow.tsx`

```typescript
type Props = { onTryLive: () => void /* plus the props CaseFileList already needs */ }
```

Renders `<section className="examples" aria-labelledby="examples-title">` with `<h2 id="examples-title">Try an example</h2>`, one button with the live label, and the existing `CaseFileList` content unchanged. Its own "Saved case files" heading may become `h3` only if no existing assertion depends on its level.

### `src/ui/useElapsedSeconds.ts`

```typescript
export function useElapsedSeconds(active: boolean): number
```

Resets to 0 when `active` turns true, increments each 1000 ms with `setInterval`, and clears the interval when inactive or unmounted.

### `src/ui/lines.ts`

`progressLines(stage, depRotLine, elapsedSeconds?)` appends ` ${elapsedSeconds}s` to the consulting line only when the stage is CONSULTING and a number is given. Other output is unchanged.

### `src/App.tsx` (layout only)

- Tagline text replaced by the Value_Prop, after the ProjectBar.
- Order in IDLE: title, ProjectBar, tagline, form, ExampleRow.
- Running stages, ERROR_GITHUB and ERROR_AI: full `TerminalOutput`. RESULTS and FALLBACK: `<details className="progress-done"><summary>analysis complete</summary>` with the same `TerminalOutput`.
- Results order vitals, forks, report, README is already in place; verify only.

### `src/ui/VitalsPanel.tsx` and `theme.css`

The badge gets a class per status with a larger font and distinct colour. The text label stays. Vitals_Numbers use `toLocaleString('en-US')`. CSS adds the report panel spacing, border, line-height and readable colour, the 360 px rules, a `minmax(140px, 1fr)` vitals grid, `:focus-visible` outlines for `button`, `input`, `a`, `summary` and `[tabindex]`, and `summary` styling. Existing `prefers-reduced-motion` rules stay.

---

## Data Models

None. Elapsed time is a number. Labels are strings.

---

## Error Handling

No new error paths. ERROR_GITHUB and ERROR_AI keep the full progress output and existing banners. If `requestSubmit` is unavailable the existing form is unchanged and the user can press the submit button.

---

## Testing Strategy

Property-based testing does not apply. The feature is presentation, and the one computed check (contrast) has a fixed set of colour pairs, so this design has no Correctness Properties section and uses example tests (Vitest, Testing Library).

- `tests/contrast.test.ts`: parse the `--crypt-*` hex values from `src/ui/theme.css`; assert WCAG contrast >= 4.5 for text and dim text on bg and on panel, each badge colour on the panel, and the error banner text on its background. Also assert `theme.css` defines `:focus-visible` rules for `button`, `input`, `a`, `summary` and `[tabindex]`.
- `tests/VitalsPanel.test.tsx` (append): `19781` shows `19,781`; badge text and class per status.
- `tests/ExampleRow.test.tsx`: heading, live button label, saved case list present.
- `tests/lines.test.ts` (append): elapsed suffix only for CONSULTING with a number.
- `tests/useElapsedSeconds.test.tsx`: fake timers; starts 0, 1 after 1000 ms, resets on re-activation, no ticks when inactive or after unmount.
- `tests/App.test.tsx` (append): value prop shown; examples row only in IDLE; live button fills the input and calls the mocked `fetchRepoVitals` with `('magenta', 'magenta')`; exactly one button matches `/exhume/i`; `analysis complete` summary visible after results with the progress text still in the DOM; full lines visible while consulting; the consulting line shows `0s` then `1s` after one second.

**Existing-test impact:** the CaseFileList heading level and the progress collapse are the most likely places for a changed assertion, as are assertions on unformatted numbers. Because the collapsed progress stays in the DOM, `getByText(/consulting the spirits/)` after results should still pass. Any changed assertion must compare formatted display text or changed structure, and every one is listed in the final summary.
