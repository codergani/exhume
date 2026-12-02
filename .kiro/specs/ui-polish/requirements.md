# Requirements Document

## Introduction
This spec polishes the presentation of Exhume: a clearer start screen with a value proposition and example row, collapsed progress after results, a stronger status badge with formatted numbers, an elapsed-seconds counter while the AI is consulted, report spacing, a 360 px layout and visible focus with checked contrast.

Scope rule: presentation only. Only files in `src/ui/` (including `src/ui/theme.css`) and layout JSX in `src/App.tsx` change. No change to logic, `src/appState.ts`, schemas, `src/ai/*`, `src/lib/*`, `src/github/*` or any other spec. No new dependencies, no images or logos, no external fonts (the existing `--mono` system stack stays).

Assumptions and limits:
- Report styling is CSS-only. `TerminalOutput` renders all report lines as one text node in a `<pre>`, so headings, a severity chip and numbered step blocks would need `TerminalOutput` to render one element per line. That change is NOT made and those items are NOT delivered. Open question for the user: approve a per-line `TerminalOutput` (typewriter per line)?
- The live example is `magenta/magenta`. It costs the same GitHub requests as any typed analysis.
- Property-based testing is not added. The feature is presentation, plus one contrast check that is an example test.

## Glossary

- **Exhume**: The client-side web application described by this spec.
- **Start_Screen**: The IDLE stage of Exhume.
- **Value_Prop**: The sentence `Paste a dead repo. Get an autopsy and a plan to bring it back.`
- **Example_Row**: The section `<section className="examples" aria-labelledby="examples-title">` with the heading `Try an example`, rendered by `src/ui/ExampleRow.tsx`.
- **Live_Example_URL**: The single constant `LIVE_EXAMPLE_URL = 'https://github.com/magenta/magenta'` in `src/ui/examples.ts`.
- **Progress_Output**: The `TerminalOutput` that shows the progress lines.
- **Running_Stage**: FETCHING, EXAMINING or CONSULTING.
- **Status_Badge**: The status label (DEAD, DYING, HIBERNATING, ALIVE) in the VitalsPanel.
- **Vitals_Numbers**: Open issues, stars and months since push shown in the VitalsPanel.
- **Elapsed_Hook**: `useElapsedSeconds(active: boolean): number` in `src/ui/useElapsedSeconds.ts`.
- **Contrast_Ratio**: The WCAG 2 contrast ratio between two colours.

## Requirements

### Requirement 1: Start screen and examples
**User Story:** As a first-time visitor, I want to understand the tool at once and try it with one click, so that I can see a result without finding a repository first.

#### Acceptance Criteria
1. WHILE the stage is IDLE, THE Exhume SHALL show the Value_Prop in `<p className="tagline">` after the Project_Bar, replacing the previous tagline text, followed by the URL form and then the Example_Row.
2. WHILE the stage is IDLE, THE Example_Row SHALL contain the heading `Try an example`, one button named `magenta/magenta · live analysis` whose label is derived from the Live_Example_URL, and the existing `CaseFileList` with unchanged content.
3. WHEN the user clicks the live example button, THE Exhume SHALL fill the URL input with the Live_Example_URL and submit the existing form so that `fetchRepoVitals` is called with `('magenta', 'magenta')`.
4. THE Exhume SHALL give no example button an accessible name containing "exhume", so that exactly one button matches `/exhume/i`.
5. WHILE the stage is not IDLE, THE Exhume SHALL not show the Example_Row.

### Requirement 2: Results order and progress collapse
**User Story:** As a reader of results, I want the finished progress log out of the way, so that vitals and the report come first.

#### Acceptance Criteria
1. THE Exhume SHALL show results in the order vitals, living forks, report, README.
2. WHILE the stage is a Running_Stage, ERROR_GITHUB or ERROR_AI, THE Exhume SHALL show the full Progress_Output as before.
3. WHILE the stage is RESULTS or FALLBACK, THE Exhume SHALL wrap the same Progress_Output in `<details className="progress-done">` that is closed by default and whose `<summary>` reads `analysis complete`.
4. WHILE the stage is RESULTS or FALLBACK, THE Exhume SHALL keep the progress lines, including the dependency-rot line, in the DOM.

### Requirement 3: Vitals badge and number formatting
**User Story:** As a reader, I want the verdict to stand out and the numbers to be readable, so that I can judge a repository at a glance.

#### Acceptance Criteria
1. THE Status_Badge SHALL render larger than the surrounding text, with one distinct colour each for DEAD, DYING, HIBERNATING and ALIVE, and SHALL keep its text label.
2. THE VitalsPanel SHALL format every Vitals_Number with `n.toLocaleString('en-US')`, so that 19781 appears as `19,781`.
3. THE Exhume SHALL leave fork star counts and the project star count unformatted as before.

### Requirement 4: Consulting elapsed time
**User Story:** As a user waiting for the AI, I want to see that time is passing, so that I know the app has not frozen.

#### Acceptance Criteria
1. WHILE the stage is CONSULTING, THE Exhume SHALL show the consulting line as `> consulting the spirits… <n>s`, where n is the elapsed whole seconds starting at `0s`.
2. WHILE the stage is CONSULTING, THE Elapsed_Hook SHALL increase n by one every 1000 ms using `setInterval`.
3. WHEN `active` turns true, THE Elapsed_Hook SHALL reset n to 0.
4. WHEN `active` turns false or the component unmounts, THE Elapsed_Hook SHALL clear the interval.
5. WHEN `progressLines` receives a number as `elapsedSeconds` and the stage is CONSULTING, THE `progressLines` function SHALL append ` <n>s` to the consulting line, and in every other case SHALL return the same lines as before.

### Requirement 5: Report styling
**User Story:** As a reader, I want the report to be easy to read, so that I can follow the plan.

#### Acceptance Criteria
1. THE Exhume SHALL style the report panel with CSS only: spacing, border, line-height and a readable text colour.
2. THE Exhume SHALL leave `TerminalOutput` rendering unchanged, and headings, a severity chip and step blocks are therefore not delivered.

### Requirement 6: Responsive layout and accessibility
**User Story:** As a user on a phone or keyboard, I want a layout that fits and controls I can see, so that I can use Exhume anywhere.

#### Acceptance Criteria
1. WHILE the viewport is 360 px wide, THE Exhume SHALL show no horizontal scroll: reduced `.exhume` padding under 480 px, `min-width: 0` on flex children, `overflow-wrap: anywhere` on long text, smaller headings and wrapping in the Project_Bar and footer.
2. THE VitalsPanel grid SHALL wrap using a minimum column width of 140 px.
3. THE README panel SHALL keep scrolling inside itself.
4. THE `theme.css` file SHALL define `:focus-visible` rules for `button`, `input`, `a`, `summary` and `[tabindex]`.
5. THE Contrast_Ratio of text and dim text SHALL be at least 4.5 on `--crypt-bg` and on `--crypt-panel`, and of each Status_Badge colour on the panel background and of the error banner text on its background SHALL be at least 4.5, checked by `tests/contrast.test.ts`.
6. THE Exhume SHALL keep the existing prefers-reduced-motion rules, and the elapsed counter SHALL not count as motion.

### Requirement 7: Constraints and non-regression
**User Story:** As a maintainer, I want this change to stay small and safe, so that existing behaviour and tests keep working.

#### Acceptance Criteria
1. THE Exhume SHALL change only files in `src/ui/`, layout JSX in `src/App.tsx`, and tests.
2. THE Exhume SHALL add no new dependency, image, SVG or font import.
3. THE Exhume SHALL change an existing test assertion only where it compares formatted display text or structure changed by this spec, and SHALL list every changed assertion in the final summary.
4. THE Exhume SHALL leave `src/appState.ts`, schemas, `src/ai/*`, `src/lib/*`, `src/github/*` and every other spec folder unchanged.
