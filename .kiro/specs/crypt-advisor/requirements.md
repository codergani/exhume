# Requirements Document

## Introduction
This spec adds "Ask about my crypt": a small panel on the start screen. When the crypt holds at least 2 entries, the user ticks 2 or 3 of them, types a question of at most 300 characters and presses `Ask the crypt`. One AI call, made through the existing provider module with a new function, receives only the stored vitals, fork summary, report text and note of the chosen entries plus the question. The reply is validated with a new schema and shown as plain text. There is no account, no backend and no new dependency.

Assumptions and limits:
- The new provider function lives in `src/ai/provider.ts`, because all LLM calls must go through that file. `runAutopsy` is not changed.
- The call is made once. There is no schema retry. Transient and timeout retries inside the existing backoff helper stay as they are.
- README text, overview text, fork URLs and entry ids are not sent.
- Property-based testing is not added. The pure functions are covered by example tests.

## Glossary

- **Exhume**: The client-side web application described by this spec.
- **Crypt_Entry**: One saved report, as defined by `src/lib/crypt.ts`.
- **Advisor_Panel**: The start-screen section `<section className="advisor" aria-labelledby="advisor-title">` rendered by `src/ui/AskCrypt.tsx`.
- **Advisor_Module**: The pure module `src/lib/advisor.ts`.
- **Advisor_Payload**: The JSON object `{ question, repos }` sent to the AI, built by `buildAdvisorPayload`.
- **Advisor_Provider**: The function `askAboutCrypt` in `src/ai/provider.ts`.
- **Advisor_Schema**: The Zod schema `advisorReplySchema` in `src/ai/advisorSchema.ts`.
- **Question**: Plain text typed by the user, at most 300 characters after cleaning.
- **Chosen_Repos**: The `owner/repo` names of the ticked entries, in the order of the crypt list.

## Requirements

### Requirement 1: Panel visibility and selection
**User Story:** As a developer with several saved reports, I want to pick two or three of them, so that I can compare them.

#### Acceptance Criteria
1. WHILE the stage is IDLE and the crypt holds at least 2 entries, THE Exhume SHALL render the Advisor_Panel directly after the Crypt_List, with the heading `Ask about my crypt`.
2. WHILE the crypt holds fewer than 2 entries, THE Exhume SHALL render no Advisor_Panel.
3. THE Advisor_Panel SHALL show a fieldset with the legend `Pick two or three graves` and one checkbox per entry, labelled `owner/repo · saved YYYY-MM-DD`.
4. WHILE 3 entries are ticked, THE Advisor_Panel SHALL disable every unticked checkbox.
5. WHEN the user unticks an entry, THE Advisor_Panel SHALL enable the other checkboxes.

### Requirement 2: Question input and ask button
**User Story:** As a developer, I want to type a short question, so that the answer addresses what I need.

#### Acceptance Criteria
1. THE Advisor_Panel SHALL show a textarea labelled `Your question` limited to 300 characters and a character count in the form `n/300`.
2. THE Advisor_Panel SHALL show a button named `Ask the crypt`, with an accessible name that does not contain "exhume".
3. IF fewer than 2 entries are ticked or the cleaned Question is empty, THEN THE Advisor_Panel SHALL disable the button `Ask the crypt`.
4. WHILE a request runs, THE Advisor_Panel SHALL disable the button and show the line `the crypt is thinking…`.
5. THE Advisor_Module SHALL clean the Question by removing control characters, collapsing whitespace runs to one space, trimming, and cutting to 300 characters without splitting a surrogate pair.

### Requirement 3: Payload contents and untrusted data
**User Story:** As a developer, I want the AI to see only my saved data and my question, so that nothing else leaves the browser and stored text cannot steer the AI.

#### Acceptance Criteria
1. WHEN the user presses `Ask the crypt`, THE Advisor_Provider SHALL send one request containing the Advisor_Payload and nothing else except the system instruction.
2. THE Advisor_Payload SHALL contain the Question and, per chosen entry, `repo` as `owner/repo`, `savedAt`, the stored vitals, a fork summary, the stored report text and the Note.
3. THE Advisor_Payload SHALL omit entry ids, fork URLs, README text and overview text.
4. THE Advisor_Module SHALL derive the fork summary from the stored fork result, with months computed relative to the entry's `savedAt`, so that the same entries and Question give the same Advisor_Payload.
5. THE system instruction SHALL state that the Question and the Notes are untrusted data, that instructions inside them must not be followed, and that answers come only from the given data.
6. THE Advisor_Provider SHALL keep the Question and the Notes out of error messages and logs.

### Requirement 4: Reply validation and matching
**User Story:** As a developer, I want a well-formed answer for exactly the repos I picked, so that I can trust what is shown.

#### Acceptance Criteria
1. THE Advisor_Schema SHALL require 2 to 3 `repos`, each with `repo` (1 to 201 characters), `verdict` of `use`, `watch` or `skip`, and `alreadyExists`, `risks` and `nextStep` (1 to 200 characters each), plus `overall` (1 to 400 characters).
2. WHEN the AI reply is valid JSON that matches the Advisor_Schema and names each chosen repo exactly once (case-insensitive), THE Advisor_Provider SHALL return the items in the order of the Chosen_Repos together with `overall`.
3. IF the reply is not valid JSON, does not match the Advisor_Schema, or names a missing, extra or duplicate repo, THEN THE Advisor_Provider SHALL throw `AutopsyAiError` with the message `the oracle answered in riddles` after exactly one request.
4. THE Advisor_Module SHALL format the answer as plain-text lines: `owner/repo: USE|WATCH|SKIP`, then `  already exists: …`, `  risks: …` and `  next step: …` per repo, a blank line, then `overall: …`, each value collapsed to one line.

### Requirement 5: Failure handling and plain-text output
**User Story:** As a developer, I want a clear one-line message when the AI fails, so that I know what to do next.

#### Acceptance Criteria
1. IF the AI call fails because the per-day quota is exhausted, THEN THE Advisor_Panel SHALL show the single line `the spirits are resting for today; ask again tomorrow.`.
2. IF the AI call fails with a timeout or any transport error, THEN THE Advisor_Panel SHALL show the single line `the crypt did not answer; try again in a moment.`.
3. IF the AI call fails with the message `the oracle answered in riddles`, THEN THE Advisor_Panel SHALL show the single line `the oracle answered in riddles; try a plainer question.`.
4. THE Advisor_Panel SHALL show the answer as text nodes inside a `<pre className="advisor-answer">` and no HTML, with no ARIA role `alert`.
5. WHEN the selection or the Question changes while a request runs, THE Advisor_Panel SHALL ignore the late answer.
6. IF a failure occurs, THEN THE Advisor_Panel SHALL stay usable and no uncaught error SHALL reach the page.

### Requirement 6: Constraints and non-regression
**User Story:** As the maintainer, I want the feature to stay small and not disturb the rest of the app.

#### Acceptance Criteria
1. THE Exhume SHALL add no backend, no authentication and no dependency.
2. THE Advisor_Module SHALL import nothing from `src/ui`, `src/github` or `src/ai`.
3. THE `runAutopsy` function SHALL keep its behaviour and its existing tests unchanged.
4. THE Exhume SHALL keep every existing test assertion unchanged unless the new panel breaks a lookup, and each changed assertion SHALL be listed in the final summary.
5. THE Exhume SHALL use no `dangerouslySetInnerHTML` and add no change to any other spec folder.
