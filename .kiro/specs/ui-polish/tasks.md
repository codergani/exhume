# Implementation Plan: ui-polish

## Overview

Vitals badge, number formatting and colours with a contrast test (task 1), the start screen and examples (task 2), progress elapsed time and collapse (task 3), report, responsive and focus CSS (task 4), then a checkpoint (task 5). All tests are example tests; there is no property-based test in this spec.

Constraints for every task: presentation only. Change only files in `src/ui/` (including `src/ui/theme.css`), layout JSX in `src/App.tsx`, and tests. No change to logic, `src/appState.ts`, schemas, `src/ai/*`, `src/lib/*`, `src/github/*` or any other spec. No new dependencies, no images, SVG or logos, no external fonts. Do not modify `requirements.md` or `design.md` of this spec.

## Tasks

- [x] 1. Vitals badge, number formatting, colours and contrast test
  - In `src/ui/VitalsPanel.tsx` format open issues, stars and months since push with `n.toLocaleString('en-US')`; add a status class so the badge is larger with distinct colours for DEAD, DYING, HIBERNATING and ALIVE, keeping the text label
  - In `src/ui/theme.css` add the badge rules using `--crypt-*` variables (new variables allowed), meeting 4.5:1 on the panel
  - Append to `tests/VitalsPanel.test.tsx`: `19781` shows `19,781`; each status shows its label and class
  - Create `tests/contrast.test.ts`: parse `--crypt-*` hex values from `src/ui/theme.css`; assert WCAG contrast >= 4.5 for text and dim text on `--crypt-bg` and `--crypt-panel`, each badge colour on the panel, and the error banner text on its background
  - List any changed existing assertion for the final summary
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 3.1, 3.2, 3.3, 6.5, 7.1, 7.2, 7.3_

- [x] 2. Start screen: value prop, examples and App wiring
  - Create `src/ui/examples.ts` with `LIVE_EXAMPLE_URL = 'https://github.com/magenta/magenta'` and the derived label `magenta/magenta · live analysis`
  - Create `src/ui/ExampleRow.tsx`: `<section className="examples" aria-labelledby="examples-title">`, `<h2 id="examples-title">Try an example</h2>`, the live button and the existing `CaseFileList` unchanged (its heading may become `h3` only if no existing assertion depends on its level)
  - In `src/App.tsx` replace the `<p className="tagline">` text with `Paste a dead repo. Get an autopsy and a plan to bring it back.` after the ProjectBar, then the form, then `ExampleRow` in IDLE only; add a form ref and on live click run `flushSync(() => setUrl(LIVE_EXAMPLE_URL))` then `formRef.current?.requestSubmit()`; leave `handleSubmit` and all logic unchanged
  - Create `tests/ExampleRow.test.tsx`: heading, live button label, saved case list present
  - Append to `tests/App.test.tsx`: value prop shown; examples row shown in IDLE only; live button fills the input and the mocked `fetchRepoVitals` is called with `('magenta', 'magenta')`; exactly one button matches `/exhume/i`
  - List any changed existing assertion for the final summary
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 7.1, 7.2, 7.3, 7.4_

- [x] 3. Progress: elapsed seconds and collapse
  - Create `src/ui/useElapsedSeconds.ts` with `useElapsedSeconds(active: boolean): number` (reset to 0 when active turns true, `setInterval` 1000 ms, cleared when inactive or unmounted)
  - In `src/ui/lines.ts` add `elapsedSeconds?: number` to `progressLines`, appending ` ${elapsedSeconds}s` to the consulting line only when the stage is CONSULTING and a number is given
  - In `src/App.tsx` call the hook with `stage === 'CONSULTING'` and pass the value; in RESULTS and FALLBACK wrap the same `TerminalOutput` in `<details className="progress-done"><summary>analysis complete</summary>…</details>` (closed by default); other stages unchanged; verify the results order vitals, forks, report, README
  - Append to `tests/lines.test.ts`: suffix only for CONSULTING with a number
  - Create `tests/useElapsedSeconds.test.tsx` with fake timers: starts 0, 1 after 1000 ms, resets on re-activation, no ticks when inactive or after unmount
  - Append to `tests/App.test.tsx`: `analysis complete` summary visible after results and the progress text still in the DOM; full lines visible while consulting; the consulting line shows `0s` then `1s` after one second (fake timers or a deferred `runAutopsy`)
  - List any changed existing assertion for the final summary
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 4.1, 4.2, 4.3, 4.4, 4.5, 6.6, 7.1, 7.3_

- [x] 4. Report CSS, responsive and focus styles
  - In `src/ui/theme.css` only: report panel spacing, border, line-height and readable colour; under 480 px reduce `.exhume` padding, size headings down, wrap the Project_Bar and footer; `min-width: 0` on flex children such as the URL input; `overflow-wrap: anywhere` on long text; vitals grid `minmax(140px, 1fr)`; keep the README `max-height` and `overflow: auto`; `:focus-visible` outlines for `button` (including `.cases button`, `.export button`, error-banner buttons), `input`, `a`, `summary` and `[tabindex]`; `summary` and `.progress-done` styling; keep the prefers-reduced-motion rules
  - Append to `tests/contrast.test.ts` a test that `theme.css` defines `:focus-visible` rules for `button`, `input`, `a`, `summary` and `[tabindex]`
  - Do not render headings, a severity chip or step blocks (not delivered, see Notes)
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 5.1, 5.2, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 7.1_

- [-] 5. Checkpoint - ui polish is shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that only `src/ui/*`, `src/ui/theme.css`, layout in `src/App.tsx` and tests changed, that no other spec folder changed, that `package.json` has no new dependencies, and that no `<img>`, `<svg>` or font import was added
  - List every changed existing assertion in the final summary
  - Ask the user for a browser check at 360 px and on desktop
  - _Requirements: 7.1, 7.2, 7.3, 7.4_

## Notes

- Report styling is CSS-only. Headings, a severity chip and numbered step blocks are NOT delivered because `TerminalOutput` renders the report as one text node in a `<pre>`. Open question: approve a per-line `TerminalOutput` (typewriter per line)?
- Scope is presentation only; logic, state machine, schemas, providers, `src/lib/*` and `src/github/*` are untouched.
- `tests/contrast.test.ts` guards the 4.5:1 contrast and the focus rules.
- This spec adds no property-based test.
- Each task references the requirements it satisfies for traceability.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5"] }
  ]
}
```
