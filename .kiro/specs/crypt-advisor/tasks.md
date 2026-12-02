# Implementation Plan: crypt-advisor

## Overview

The pure advisor module with tests (task 1), the schema and provider function with tests (task 2), the panel, App wiring and tests (task 3), then a checkpoint (task 4). All tests are example tests; there is no property-based test in this spec.

Constraints for every task: no new dependencies, no backend, no `dangerouslySetInnerHTML`, no change to `runAutopsy` behaviour or any other spec folder. Do not modify `requirements.md` or `design.md` of this spec.

## Tasks

- [x] 1. Pure advisor module and tests
  - Create `src/lib/advisor.ts` with `ADVISOR_MIN`, `ADVISOR_MAX`, `QUESTION_MAX`, the types, `canAsk`, `toggleSelection`, `cleanQuestion`, `validateAsk`, `buildAdvisorPayload`, `matchReply` and `formatAdvisorLines` as in the design; import only types from `./crypt` and `buildForkSummary` from `./forks`; no I/O, clock or randomness
  - Create `tests/advisor.test.ts` with example tests: `canAsk`; `toggleSelection` add, remove, max, no mutation; `cleanQuestion` collapse, control characters, 300 cap without splitting a surrogate pair; `validateAsk` reasons; `buildAdvisorPayload` has only the allowed keys, no URLs, no ids, is deterministic, and handles available and skipped forks; `matchReply` accepts the exact set in any order and case and rejects missing, extra and duplicate repos; `formatAdvisorLines` exact output
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.4, 1.5, 2.3, 2.5, 3.2, 3.3, 3.4, 4.2, 4.3, 4.4, 6.2_

- [x] 2. Reply schema and provider function
  - Create `src/ai/advisorSchema.ts` with `advisorReplySchema` as in the design
  - In `src/ai/provider.ts` add `ADVISOR_INSTRUCTION`, the private `parseJsonReply(text)` helper (used by `callAI` and `askAboutCrypt`, keeping the `AI response was not valid JSON` message in `callAI`) and `export async function askAboutCrypt(payload)` making exactly one request; any invalid reply throws `AutopsyAiError('the oracle answered in riddles')`; the question and notes never appear in error messages or logs; leave `runAutopsy` unchanged
  - Append tests to `tests/provider.test.ts` using the existing Firebase mocks: instruction wording, prompt equals the serialised payload, one `generateContent` call on a valid reply, matched items returned, invalid JSON, schema mismatch (`overall` 401 characters, verdict `maybe`, 4 repos, `alreadyExists` 201 characters) and repo mismatch each throw the riddles error after exactly one call, per-day 429 sets `quotaExhausted`, a timeout is retried once then throws, the question never appears in an error message; do not change existing tests
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 3.1, 3.5, 3.6, 4.1, 4.2, 4.3, 5.1, 5.2, 6.1, 6.3_

- [x] 3. Panel, App wiring and tests
  - Create `src/ui/AskCrypt.tsx` as in the design (hidden below 2 entries, checkboxes with the fourth disabled at 3, textarea with `maxLength={300}` and `n/300` count, button `Ask the crypt`, thinking line, one error line, plain-text `<pre className="advisor-answer">` in an `aria-live="polite"` wrapper, stale-answer guard through a request id ref, `ask` prop defaulting to `askAboutCrypt`, no ARIA `alert`)
  - Add `.advisor`, `.advisor-answer` and `.advisor-error` rules to `src/ui/theme.css` using existing theme variables, with a visible focus style for the new controls
  - In `src/App.tsx` render `<AskCrypt entries={crypt.entries} />` in IDLE directly after `<CryptList>`; change nothing else
  - Create `tests/AskCrypt.test.tsx`: hidden with 0 or 1 entry; checkboxes; fourth disabled at 3; question `maxLength` and counter; button disabled until 2 are picked and a question is typed; success shows the plain-text answer and the injected `ask` got the built payload; quota, timeout and riddles each show their one line; HTML-looking answer text renders literally; a stale answer is ignored; no button name matches `/exhume/i`
  - Append one App test to `tests/App.test.tsx`: the panel appears with 2 pre-written entries and is absent with 1; do not press `Ask the crypt` there; list any existing assertion that had to change
  - Run `npm test`, `npx tsc -b` and `npm run lint`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.4, 6.5_

- [-] 4. Checkpoint - crypt advisor is shippable
  - Run `npm test`, `npm run lint` and `npm run build`; all must pass
  - Confirm with `git diff` that no other spec folder changed, that `package.json` has no new dependencies, that no `dangerouslySetInnerHTML` was added and that `runAutopsy` is unchanged
  - List every changed existing assertion in the final summary
  - Ask the user for a browser check (two or three entries, a question, the answer, and the error lines)
  - _Requirements: 6.1, 6.3, 6.4, 6.5_

## Notes

- The new provider function lives in `src/ai/provider.ts` because all LLM calls must go through that file.
- README text, overview text, fork URLs and ids are never sent.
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
