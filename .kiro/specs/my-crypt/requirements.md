# Requirements Document

## Introduction
This spec adds "My crypt": a private list of saved reports kept in the browser's localStorage under one key. A user saves a finished report from the RESULTS or FALLBACK screen, sees the saved reports on the start screen (newest first), reopens one without any network or AI call, edits its note, deletes it, and exports the whole crypt as one JSON file. There is no import, no account and no backend.

Assumptions and limits:
- "Forks summary" is interpreted as the `ForkResult` shown on screen, because the ForksPanel needs fork links and the AI-payload `ForkSummary` has none. An `unavailable` `ForkResult` is saved as `skipped`.
- README text and dependency-rot data are NOT stored. An opened entry shows no README panel, and its dependency rot is a skipped report with the reason `saved in your crypt; not measured`.
- Property-based testing is not added. The pure functions are covered by example tests.

## Glossary

- **Exhume**: The client-side web application described by this spec.
- **Crypt**: The list of saved entries, stored in localStorage under `exhume.crypt.v1` as JSON `{ "version": 1, "entries": [...] }`.
- **Crypt_Entry**: One saved report with `id`, `owner`, `repo`, `savedAt`, `note`, `vitals`, `forks` and `report`.
- **Crypt_Module**: The pure module `src/lib/crypt.ts`.
- **Crypt_Storage**: The impure localStorage wrapper `src/ui/cryptStorage.ts`.
- **Crypt_List**: The start-screen section `<section className="crypt" aria-labelledby="crypt-title">` rendered by `src/ui/CryptList.tsx`.
- **Save_Control**: The note input and the button `Save to my crypt`, rendered by `src/ui/SaveToCrypt.tsx`.
- **Crypt_Label**: The line `saved in your crypt · YYYY-MM-DD, not live data` rendered by `src/ui/CryptLabel.tsx`, with no ARIA role.
- **Note**: Plain text of at most 300 characters; control characters other than newline are not allowed.
- **Sample**: A saved case file opened from the existing case file list.
- **Max_Entries**: 20, the maximum number of Crypt_Entry items.

## Requirements

### Requirement 1: Save a report to the crypt
**User Story:** As a developer who analysed a repository, I want to save the report in my browser, so that I can read it again without spending GitHub or AI requests.

#### Acceptance Criteria
1. WHILE the stage is RESULTS or FALLBACK and no Sample and no Crypt_Entry is open, THE Exhume SHALL show the Save_Control after the export buttons, containing a labelled input `Note (optional)` limited to 300 characters and a button `Save to my crypt`.
2. WHILE a Sample or a Crypt_Entry is open, THE Exhume SHALL not show the Save_Control.
3. WHEN the user clicks `Save to my crypt` and the Crypt holds fewer than Max_Entries, THE Exhume SHALL store a Crypt_Entry holding the owner and repo, the current ISO date, the vitals, the shown fork result, the report and the Note, as the first entry of the Crypt.
4. WHEN an entry is saved, THE Save_Control SHALL disable the button and show the line `laid to rest in your crypt.`.
5. WHEN a Crypt_Entry is created from an `unavailable` fork result, THE Exhume SHALL store the forks as `skipped`.
6. THE Crypt_Entry SHALL not contain README text or dependency-rot data.

### Requirement 2: Crypt list, opening, notes and deleting
**User Story:** As a developer, I want to see my saved reports on the start screen and manage them, so that I can return to the ones that matter.

#### Acceptance Criteria
1. WHILE the stage is IDLE and the Crypt holds at least one entry, THE Crypt_List SHALL appear after the Example_Row with the heading `My crypt`, the line `stored in this browser only`, and the entries newest first.
2. WHILE the Crypt holds no entry and storage is available, THE Exhume SHALL render no Crypt_List.
3. THE Crypt_List SHALL show for each entry a button named `owner/repo · saved YYYY-MM-DD`, the Note as plain text when the Note is not empty, a button `Edit note` and a button `Delete`, whose accessible names include `owner/repo`.
4. WHEN the user clicks an entry button, THE Exhume SHALL show the RESULTS stage with the stored vitals, forks and report, the Crypt_Label, and no README panel, without calling GitHub or the AI provider.
5. WHEN the user clicks `Edit note`, THE Crypt_List SHALL show a textarea limited to 300 characters with the buttons `Save note` and `Cancel`.
6. WHEN the user clicks `Save note`, THE Exhume SHALL store the trimmed, cut and cleaned Note for that entry and show it.
7. WHEN the user clicks `Delete`, THE Exhume SHALL remove that entry from the Crypt immediately, without a confirmation dialog.
8. WHEN the user starts a new analysis or resets, THE Exhume SHALL clear the open-entry state and remove the Crypt_Label.
9. THE Exhume SHALL show only text nodes for stored values and no HTML.

### Requirement 3: Export
**User Story:** As a developer, I want to download my crypt, so that I keep a copy outside the browser.

#### Acceptance Criteria
1. WHILE the Crypt_List is shown, THE Crypt_List SHALL contain a button `Export my crypt`.
2. WHEN the user clicks `Export my crypt`, THE Exhume SHALL download one file `exhume-crypt.json` of type `application/json;charset=utf-8` containing `{ "app": "Exhume", "kind": "crypt-export", "version": 1, "exportedAt", "entries" }`.
3. WHEN the user clicks `Export my crypt`, THE Exhume SHALL make no network request.
4. THE Exhume SHALL offer no import.
5. THE `downloadTextFile` function SHALL accept an optional MIME type and SHALL keep `text/markdown;charset=utf-8` when none is given.

### Requirement 4: Cap of 20 entries
**User Story:** As a developer, I want a small fixed limit, so that the crypt stays within browser storage.

#### Acceptance Criteria
1. WHEN `addEntry` receives a list of Max_Entries or more entries, THE Crypt_Module SHALL return `{ ok: false, reason: 'full' }` and SHALL leave the list unchanged.
2. WHEN the user clicks `Save to my crypt` and the Crypt holds Max_Entries entries, THE Save_Control SHALL show the line `your crypt is full (20 of 20). delete an entry first.` and SHALL save nothing.
3. THE `addEntry` function SHALL not mutate its input list.

### Requirement 5: Storage failure and corrupt data
**User Story:** As a user whose browser blocks storage or holds damaged data, I want the app to keep working, so that analysis is never lost.

#### Acceptance Criteria
1. THE Crypt_Storage SHALL wrap every localStorage access, including the read of `window.localStorage`, in try/catch, SHALL log nothing, and SHALL report failure as `available: false` or `false`.
2. IF storage is unavailable on the start screen, THEN THE Crypt_List SHALL show only the line `this browser will not keep a crypt; the app still works.`.
3. IF writing to storage fails when the user saves, THEN THE Save_Control SHALL show the line `this browser will not keep a crypt; the report is still here.` and the report SHALL stay on screen.
4. IF the stored value is null, not valid JSON, not an object, or has a version other than 1, THEN THE `parseCrypt` function SHALL return an empty list.
5. IF a stored entry has an invalid id, owner, repo, `savedAt`, Note, vitals, forks or report, THEN THE `parseCrypt` function SHALL drop that entry and keep the valid ones.
6. WHEN stored entries share an id, THE `parseCrypt` function SHALL keep the first.
7. THE `parseCrypt` function SHALL return entries sorted newest first by `savedAt`, ties by id, and SHALL never throw.
8. THE `parseCrypt` function SHALL validate each report with the injected report validator and SHALL check `generatedAt` as a strict ISO date.

### Requirement 6: Constraints and non-regression
**User Story:** As a maintainer, I want this change to stay small and safe, so that existing behaviour and tests keep working.

#### Acceptance Criteria
1. THE Crypt_Module SHALL import nothing from `src/ui`, `src/github` or `src/ai`, and SHALL perform no I/O, no clock read and no random call.
2. THE Exhume SHALL give no new button an accessible name containing "exhume", so that exactly one button matches `/exhume/i`.
3. THE Crypt_Label SHALL have no ARIA role, so that existing `getByRole('note')` lookups on the Sample label are unaffected.
4. THE Exhume SHALL add no new dependency, no backend call, no `dangerouslySetInnerHTML` and no change to `src/appState.ts`.
5. THE Exhume SHALL leave every other spec folder unchanged.
6. THE Exhume SHALL change an existing test assertion only where a new button breaks a lookup, and SHALL list every changed assertion in the final summary.
