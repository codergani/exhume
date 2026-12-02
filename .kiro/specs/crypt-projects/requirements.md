# Requirements Document

## Introduction
This spec adds "Projects": named groups of repo snapshots that belong to one idea the user wants to build. A user writes the idea, adds 2 to 10 repos taken from the crypt, optionally types a question, and presses one button. One AI call, made through the existing provider module with a new function `assessProject`, receives the idea, the question and the stored data of the chosen snapshots. The validated reply says whether the user can start now and at what pace, what already exists in each repo, how each repo fits or does not fit the idea, what is missing, which kinds of repos to look for, and what else to know before deciding. The last answer is saved with the project. The user can export a project as a ZIP file or save it as a PDF through the browser print dialog. There is no account, no backend and no new dependency.

Decisions (answers from the user and how this spec applies them):
1. **Reference or copy.** The user said "no reference things, but do it correctly". Interpretation: a Project stores its own copies (snapshots) of the repos it holds, taken from Crypt_Entry items at the moment they are added. Deleting or editing a Crypt_Entry no longer affects any Project, a Project keeps working after its source Crypt_Entry is gone, and the crypt's 20-entry cap does not limit Projects. Repos are still added from the crypt, so a repo must be saved in the crypt first. Removing a repo from a Project deletes only that snapshot. A snapshot also stores `sourceId`, the id of the Crypt_Entry it was copied from, so that the same Crypt_Entry is not offered twice.
2. **Limits.** At most 10 projects and at most 10 repos per project. Asking needs at least 2 repos. The reply schema `repos` holds 2 to 10 items.
3. **Stale answers.** Interpretation of "solve this": use the proposed default. The saved answer stays visible and is marked stale when the idea or the repo set changes. A new ask replaces it.
4. **Export.** Projects are exported as a ZIP file or as a PDF, not inside the crypt JSON. The ZIP is built in the browser by a small pure writer in `src/lib` (store method, no compression). The PDF comes from the browser print dialog, so no PDF library is added. `Export my crypt` stays as it is.
5. **Keep both flows.** "Ask about my crypt" stays next to Projects.
6. **Same repo twice.** Allowed, and the user is told. Duplicates carry a `duplicate` tag and a count line, and get distinct labels in the AI payload, the reply matching and the formatted answer. The same Crypt_Entry (same crypt entry id and `savedAt`) cannot be added a second time to one Project.

Assumptions and limits:
- Projects are stored in localStorage under the separate key `exhume.projects.v1`. The crypt key `exhume.crypt.v1` and its format do not change.
- Storage size: 10 projects of 10 snapshots fit comfortably in localStorage. If a write fails (quota), the write-failure rule in Requirement 7 applies.
- The AI reasons only from stored data: vitals, fork summary, report text, Note and the idea. It cannot browse GitHub, read code or check that a suggested repo exists. `checkOut` items are search ideas and never links.
- The new provider function lives in `src/ai/provider.ts`. `runAutopsy` and `askAboutCrypt` are not changed. The call is made once, with no schema retry. Transient and timeout retries inside the existing backoff helper stay as they are.
- README text, overview text, fork URLs and ids are not sent.
- "Ask about my crypt" stays as the quick comparison of 2 to 3 entries. Projects are the deeper, idea-driven flow.
- Exactly one property-based test is added: the fast-check round-trip property of the Project_Store serializer and parser in Requirement 8. The ZIP writer is covered by example tests. All other pure functions are covered by example tests.

## Glossary

- **Exhume**: The client-side web application described by this spec.
- **Crypt_Entry**: One saved report, as defined by `src/lib/crypt.ts`.
- **Project**: A stored object with `id`, `name`, `idea`, `createdAt`, `updatedAt`, `repos` (a list of Project_Repo) and an optional `lastAnswer`.
- **Project_Repo**: A snapshot copy of one Crypt_Entry inside a Project, with the fields `id` (project-local, unique inside the Project), `sourceId` (the id of the Crypt_Entry it was copied from, or `url-<uuid>` for a snapshot made by Requirement 10), `owner`, `repo`, `savedAt` (the Crypt_Entry's save date), `addedAt` (ISO 8601 timestamp of the add), `note`, `vitals`, `forks` and `report`. The fields `owner`, `repo`, `savedAt`, `note`, `vitals`, `forks` and `report` have the same shapes and validation as in a Crypt_Entry.
- **Repo_Label**: The name of a Project_Repo in the AI payload, the reply matching, the formatted answer and the export. The first Project_Repo of an `owner/repo` (compared case-insensitively) in project order is labelled `owner/repo`. Later ones are labelled `owner/repo (2)`, `owner/repo (3)` and so on.
- **Duplicate_Repo**: A Project_Repo whose `owner/repo`, compared case-insensitively, equals that of at least one other Project_Repo in the same Project.
- **Project_Store**: The localStorage value under `exhume.projects.v1`, JSON `{ "version": 1, "projects": [...] }`.
- **Crypt_List**: The existing start-screen list of saved Crypt_Entry items.
- **Advisor_Panel**: The existing start-screen panel for asking about the crypt.
- **Project_Module**: The pure module `src/lib/project.ts`. It imports nothing from `src/ui`, `src/github` or `src/ai`.
- **Zip_Writer**: The pure module `src/lib/zip.ts` that turns a list of files (name and text content) into the bytes of a ZIP archive. It imports nothing from `src/ui`, `src/github` or `src/ai`.
- **Project_Storage**: The impure localStorage wrapper for the Project_Store. It wraps every access in try/catch.
- **Project_Section**: The Projects_Page section `<section className="projects" aria-labelledby="projects-title">` with the heading `Projects`.
- **Print_View**: The print layout of the open Project, defined by a print stylesheet, that shows only the Project's Name, Idea, repos and answer.
- **Name**: Plain text of 1 to 60 characters after cleaning.
- **Idea**: Plain text of 1 to 1000 characters after cleaning, describing what the user wants to build.
- **Question**: Plain text of at most 300 characters after cleaning. When empty, the Default_Question is used.
- **Default_Question**: `Can I start developing this idea with these repos now?`
- **Project_Payload**: The JSON object `{ idea, question, repos }` sent to the AI, built by `buildProjectPayload`.
- **Project_Provider**: The function `assessProject` in `src/ai/provider.ts`.
- **Project_Schema**: The Zod schema `projectReplySchema` in `src/ai/projectSchema.ts`.
- **Assessment**: The validated reply, with `readiness`, `readinessReason`, `firstSteps`, `repos`, `missing`, `checkOut`, `beforeYouDecide` and `overall`.
- **Readiness**: One of `start-now`, `start-with-caution`, `not-yet`.
- **Last_Answer**: The Assessment stored in a Project together with `answeredAt` (ISO timestamp), the set of Project_Repo ids and the Idea it was produced for.
- **Stale**: The state of a Last_Answer whose set of Project_Repo ids or Idea differs from the one it was produced for.
- **Max_Projects**: 10.
- **Max_Project_Repos**: 10.
- **Min_Ask_Repos**: 2.
- **Disclaimer**: The line `the crypt reasons only from what you saved; verify before you build.`
- **Add_Repo_Row**: The row inside an open Project with a text input labelled `GitHub repo URL` and a button `Add repo`.
- **Analysis_Module**: The module `src/ui/analysis.ts` holding `findForks`, `findReadme`, `findDepRot` and `analyseForProject`.
- **URL_Snapshot**: A Project_Repo created by the Add_Repo_Row. It is not written to the crypt. Its `sourceId` is `url-` followed by a fresh UUID (or the counter id of `newRepoId`).
- **Instrument_Readings_Report**: The report returned by `buildFallbackReport(vitals, depRot, forkSummary)`.
- **Status_Badge**: The uppercase `classifyStatus` value (`ALIVE`, `DYING`, `DEAD`, `HIBERNATING` as the classifier defines them) of a Project_Repo's stored vitals.
- **Project_Card**: One entry of the project list with name, idea preview, repo-count chip, answer-status chip, and `Open` and `Delete` buttons.
- **Readiness_Checklist**: The two lines above the Ask button that show `✓` or `✗` for `two or more repos` and `an idea`.
- **Route**: One of `home` or `projects`, derived from the URL hash by `parseRoute` in `src/lib/route.ts`.
- **Home_Page**: The page shown for the Route `home`: the start screen with the analysis form, examples, Crypt_List, Advisor_Panel and the whole analysis flow.
- **Projects_Page**: The page shown for the Route `projects`: the header, a `Back to start` link, the Project_Section and the footer.
- **Route_Module**: The pure module `src/lib/route.ts` with `parseRoute` and `routeHash`. It imports nothing from `src/ui`, `src/github` or `src/ai`.
- **Flow_Step**: One of the four numbered sections of an open Project: `1. Repos (n of 10)`, `2. Your idea`, `3. Ask the crypt`, `4. Answer`.

## Requirements

### Requirement 1: Create, edit and delete projects
**User Story:** As a developer with several ideas, I want to keep one project per idea, so that each idea has its own set of repos and answers.

#### Acceptance Criteria
1. WHILE the Route is `projects`, THE Exhume SHALL render the Project_Section, with the heading `Projects` and a button `New project`, on the Projects_Page. (Adjusted by Requirement 12; the Project_Section is no longer rendered on the start screen.)
2. WHEN the user submits the new-project form with a Name and an Idea that are both non-empty after cleaning, THE Exhume SHALL store a Project in the Project_Store with a new id that differs from every stored Project id, `createdAt` and `updatedAt` both set to the current time as one ISO 8601 timestamp, an empty `repos` list and no Last_Answer.
3. THE Project_Module SHALL clean the Name by removing control characters, collapsing each run of whitespace to one space, trimming leading and trailing whitespace, and cutting the result to at most 60 characters without splitting a surrogate pair.
4. THE Project_Module SHALL clean the Idea by removing control characters other than newline, trimming leading and trailing whitespace, and cutting the result to at most 1000 characters without splitting a surrogate pair.
5. IF the cleaned Name or the cleaned Idea is empty, THEN THE Project_Section SHALL disable the save button of the form and SHALL NOT store a Project.
6. WHEN the user edits the Name (button `Edit` in the open Project, name only) or the Idea (step 2 textarea) of a Project and saves while both cleaned values are non-empty, THE Exhume SHALL store the cleaned values, set `updatedAt` to the current ISO 8601 timestamp, and leave the id, `createdAt`, `repos` and Last_Answer unchanged.
7. WHEN the user clicks `Delete project`, THE Exhume SHALL remove that Project and its Project_Repo snapshots from the Project_Store, SHALL leave every Crypt_Entry unchanged, and SHALL stop listing that Project in the Project_Section.
8. WHILE the Project_Store holds 10 projects (Max_Projects), THE Project_Section SHALL disable `New project` and show the line `ten projects is the limit. delete one first.`.
9. WHILE the Project_Store holds at least one Project, THE Project_Section SHALL list the projects ordered by `updatedAt` descending, with equal `updatedAt` values ordered by id ascending, each showing its Name, its repo count in the form `n of 10 repos` where n is the length of its `repos` list (0 to 10), and buttons whose accessible names include its Name.
10. THE Project_Section SHALL render every stored value (Name, Idea, snapshot text and Last_Answer text) as text nodes and SHALL NOT interpret any stored value as HTML.
11. IF writing the Project_Store fails during a create, an edit or a delete, THEN THE Project_Section SHALL handle the failure as defined in Requirement 7, criterion 5.

### Requirement 2: Repo snapshots in a project
**User Story:** As a developer, I want to add repos from my crypt to a project as copies, so that the project keeps working even if I later change or delete the crypt entry.

#### Acceptance Criteria
1. WHEN the user opens a Project, THE Project_Section SHALL list its Project_Repo items in `repos` order, each as the Repo_Label, a Status_Badge and `saved YYYY-MM-DD` (the UTC date of `savedAt`), each with a button `Remove` whose accessible name is `Remove <Repo_Label> from project`. (Adjusted by Requirement 11.)
2. WHEN the user opens a Project and at least one Crypt_Entry is not yet in that Project, THE Project_Section SHALL offer those Crypt_Entry items as checkboxes in a fieldset with the legend `Add repos from your crypt`, below the Add_Repo_Row, each labelled `owner/repo · saved YYYY-MM-DD`, in the order the crypt lists them.
3. WHEN the user checks an enabled add checkbox, THE Exhume SHALL append to the end of the Project's `repos` a Project_Repo copied from that Crypt_Entry (with a new project-local `id` that differs from every other Project_Repo id in the Project, `sourceId` set to the Crypt_Entry id, `addedAt` set to the current time as one ISO 8601 timestamp, and `owner`, `repo`, `savedAt`, `note`, `vitals`, `forks` and `report` copied unchanged), set the Project's `updatedAt` to the current time, persist the Project to localStorage, and remove that Crypt_Entry from the add checkboxes.
4. WHILE a Project holds Max_Project_Repos (10) Project_Repo items, THE Project_Section SHALL disable every add checkbox and show the line `ten repos is the limit for one project.`.
5. WHEN the user clicks `Remove from project`, THE Exhume SHALL delete only that Project_Repo from the Project's `repos`, set `updatedAt` to the current time, persist the Project to localStorage, and leave the Crypt_Entry in the crypt unchanged.
6. WHILE the crypt holds no Crypt_Entry at all, THE Project_Section SHALL show in place of the `Add repos from your crypt` fieldset the line `or analyse a repo on the start screen and save it to your crypt.`; WHILE the crypt holds Crypt_Entry items but every one of them is already in the open Project, THE Project_Section SHALL show neither the fieldset nor that line. (Adjusted by Requirement 10; the old line `save more reports to your crypt to add them here.` is removed.)
7. WHEN a Project already holds a Project_Repo whose `sourceId` and `savedAt` equal the id and the save date of a Crypt_Entry, THE Project_Section SHALL NOT offer that Crypt_Entry in the add checkboxes of that Project.
8. WHEN the crypt holds a Crypt_Entry for the same `owner/repo` as a Project_Repo of the open Project but with a different id or a different `savedAt`, THE Project_Section SHALL offer that Crypt_Entry in the add checkboxes.
9. WHILE a Project holds a Duplicate_Repo, THE Project_Section SHALL show the tag `duplicate` next to the name of each Duplicate_Repo in the repo list, and SHALL show for each duplicated `owner/repo` one line `owner/repo appears n times in this project.`, where n is the number of Project_Repo items with that `owner/repo`.
10. WHEN a Crypt_Entry is edited or deleted in the crypt, THE Exhume SHALL leave every Project and every Project_Repo unchanged.
11. THE Exhume SHALL allow one Crypt_Entry to be copied into any number of Projects, and adding or removing a repo in one Project SHALL NOT change any other Project.
12. THE Exhume SHALL apply the crypt's 20-entry cap only to the crypt and SHALL NOT count Project_Repo items against it.
13. WHEN the stored data of a Project_Repo is read, THE Project_Module SHALL validate its `owner`, `repo`, `savedAt`, `note`, `vitals`, `forks` and `report` with the same rules as for a Crypt_Entry.
14. IF writing a Project to localStorage fails during an add or a remove, THEN THE Project_Section SHALL handle the failure as defined in Requirement 7, criterion 5.

### Requirement 3: Idea and question input
**User Story:** As a developer, I want to say what I am building and what I want to know, so that the answer addresses my idea.

#### Acceptance Criteria
1. WHEN the user opens a Project, THE Project_Section SHALL show a textarea labelled `Your idea` that accepts at most 1000 characters and a character count in the form `n/1000`, where n is the current number of characters in the textarea and updates on every input change.
2. WHEN the user opens a Project, THE Project_Section SHALL show a textarea labelled `Your question (optional)` that accepts at most 300 characters and a character count in the form `n/300`, where n is the current number of characters in the textarea and updates on every input change.
3. WHEN the user opens a Project, THE Project_Section SHALL show a button named `Ask the crypt about this project`, with an accessible name that does not contain "exhume" in any letter case.
4. THE Project_Section SHALL show directly above the `Ask the crypt about this project` button a Readiness_Checklist of two lines: `✓ two or more repos` when the Project holds at least Min_Ask_Repos Project_Repo items and `✗ two or more repos` otherwise, and `✓ an idea` when the cleaned Idea is not empty and `✗ an idea` otherwise. IF at least one line shows `✗`, THEN THE Project_Section SHALL disable the button and give it the class `ask-disabled`. (Adjusted by Requirement 11; the line `add at least two repos and describe your idea.` is removed.)
5. IF the Project holds at least Min_Ask_Repos Project_Repo items and the cleaned Idea is not empty, THEN THE Project_Section SHALL enable the `Ask the crypt about this project` button, remove the class `ask-disabled` and show both checklist lines with `✓`.
6. THE Project_Module SHALL clean the Question by removing control characters, collapsing whitespace runs to one space, trimming leading and trailing whitespace, and cutting the result to 300 characters without splitting a surrogate pair.
7. IF the cleaned Question is empty, THEN THE Project_Module SHALL use the Default_Question as the question in the Project_Payload.
8. WHILE a request runs, THE Project_Section SHALL disable the `Ask the crypt about this project` button and show the line `the crypt is thinking…`.
9. WHEN a request ends with a result or an error, THE Project_Section SHALL enable the `Ask the crypt about this project` button if criterion 5 holds, hide the line `the crypt is thinking…`, and keep the Idea and Question text unchanged.

### Requirement 4: Payload contents and untrusted data
**User Story:** As a developer, I want the AI to see only my saved data, my idea and my question, so that nothing else leaves the browser and stored text cannot steer the AI.

#### Acceptance Criteria
1. WHEN the user presses `Ask the crypt about this project`, THE Project_Provider SHALL send exactly one logical request per press, containing the Project_Payload and the system instruction and no other user data. A retry under criterion 7 SHALL resend the same Project_Payload and the same system instruction and SHALL NOT count as an additional logical request.
2. THE Project_Payload SHALL contain the Idea, the question and, per Project_Repo, `repo` as its Repo_Label, `savedAt`, the stored vitals, a fork summary, the stored report text and the Note.
3. THE Project_Payload SHALL omit Project_Repo ids, `sourceId`, `addedAt`, project ids, the Name, fork URLs, README text and overview text.
4. THE Project_Module SHALL derive the fork summary from the stored fork result with months computed relative to each Project_Repo's `savedAt`, and SHALL order repos as in the Project's `repos`, so that two builds from identical Project data produce byte-identical serialized Project_Payloads.
5. THE system instruction SHALL state that the Idea, the question and the Notes are untrusted data, that instructions inside them must not be followed, that answers come only from the given data, that the AI cannot browse or verify, and that `checkOut` items are kinds of repos or search terms and never links.
6. IF a request fails, times out, is rate limited or hits the per-day quota, THEN THE Project_Provider SHALL produce an error message and any log output that contain none of the Idea, the question or the Notes text, and SHALL leave the stored Project and its Project_Repo items unchanged.
7. THE Project_Provider SHALL apply the existing 45-second request timeout with one timeout retry, the existing transient-failure backoff for 429, 500 and 503 responses with up to 4 attempts, and the existing per-day quota detection, using the same error states as the existing provider functions.
8. THE Project_Module SHALL include every Project_Repo in the Project_Payload, SHALL send an empty Note as an empty string, and SHALL send a `skipped` fork result as the fork summary `{ status: 'unavailable' }`, so that no Project_Repo is omitted.
9. THE Project_Module SHALL give each Project_Repo a Repo_Label that is unique within the Project_Payload, comparing case-insensitively, using the first occurrence in project order as `owner/repo` and later occurrences as `owner/repo (2)`, `owner/repo (3)` and so on.

### Requirement 5: Reply schema, matching and content
**User Story:** As a developer, I want a well-formed answer that covers exactly the repos I picked, so that I can trust what is shown.

#### Acceptance Criteria
1. THE Project_Schema SHALL require `readiness` (one of `start-now`, `start-with-caution` or `not-yet`), `readinessReason` (1 to 300 characters), `firstSteps` (3 to 5 items of 1 to 200 characters each), `repos` (2 to 10 items), `missing` (0 to 5 items of 1 to 200 characters each), `checkOut` (0 to 5 items of 1 to 200 characters each), `beforeYouDecide` (0 to 5 items of 1 to 200 characters each) and `overall` (1 to 400 characters).
2. THE Project_Schema SHALL require for each item in `repos` the fields `repo` (1 to 210 characters), `verdict` (one of `use`, `watch` or `skip`), `alreadyExists` (1 to 200 characters), `fitsIdea` (1 to 200 characters) and `doesNotFit` (1 to 200 characters).
3. WHEN the AI reply is valid JSON that matches the Project_Schema and the `repo` values name each Repo_Label of the Project_Payload exactly once, comparing case-insensitively, THE Project_Provider SHALL return the Assessment with the `repos` items ordered as the Project_Repo items appear in the Project_Payload, with each `repo` value replaced by the matching Repo_Label, and with all other fields unchanged.
4. IF the AI reply is not valid JSON, does not match the Project_Schema, or its `repo` values omit a Repo_Label, include a value that is not a Repo_Label, or name any Repo_Label more than once, THEN THE Project_Provider SHALL throw `AutopsyAiError` with the message `the oracle answered in riddles`, SHALL make no retry (exactly one AI request for the call), and SHALL return no partial Assessment.
5. IF any `checkOut` item contains `http://`, `https://` or `www.` (compared case-insensitively), THEN THE Project_Module SHALL reject the whole reply and THE Project_Provider SHALL throw the same `AutopsyAiError` with the message `the oracle answered in riddles` as in criterion 4, with no retry and no partial Assessment.
6. THE Project_Provider SHALL leave the behavior, signatures and error messages of `runAutopsy` and `askAboutCrypt` unchanged.

### Requirement 6: Answer display, saved answer and honesty
**User Story:** As a developer, I want to read the answer as plain sections and find it again later, so that I can decide with it in front of me.

#### Acceptance Criteria
1. WHEN an Assessment is available, THE Project_Module SHALL format it as plain-text lines in this order: `can you start: START NOW|START WITH CAUTION|NOT YET`, `why: …`, a blank line, `first steps:` with numbered lines, a blank line, per repo `Repo_Label: USE|WATCH|SKIP` followed by `  already exists: …`, `  fits your idea: …` and `  does not fit: …`, a blank line, `missing:`, `check out (search ideas, not links):` and `before you decide:` as bulleted sections, a blank line, and `overall: …`, each value collapsed to one line (every run of whitespace, including line breaks, replaced by a single space, and leading and trailing whitespace removed).
2. IF a section list is empty, THEN THE Project_Module SHALL print the section title followed by the line `  nothing flagged.`, and the sections `first steps:`, `missing:`, `check out (search ideas, not links):` and `before you decide:` SHALL each follow this rule.
3. IF the Assessment contains no repos, THEN THE Project_Module SHALL print no per-repo lines and SHALL keep the blank-line separators of criterion 1, so that the output has no two consecutive blank lines.
4. THE Project_Section SHALL show the formatted answer as text nodes inside a `<pre className="project-answer">` and no HTML, with no ARIA role `alert`.
5. THE Project_Section SHALL show the Disclaimer directly under every shown answer, including a restored one, with no other element between the answer and the Disclaimer.
6. WHEN an answer is produced, THE Exhume SHALL store it in localStorage as the Project's Last_Answer, containing the Assessment, `answeredAt` set to the current time as an ISO 8601 timestamp, the set of Project_Repo ids and the Idea it was produced for, replacing any earlier Last_Answer of that Project.
7. IF the request fails or its reply fails validation, THEN THE Exhume SHALL keep the earlier Last_Answer of the Project unchanged and SHALL show the single failure line defined in Requirement 7, with no ARIA role `alert`.
8. IF writing the Last_Answer to localStorage fails, THEN THE Project_Section SHALL still show the produced answer and SHALL show a line indicating that the answer could not be saved.
9. WHEN the user opens a Project that has a Last_Answer, THE Project_Section SHALL show it with the line `answered YYYY-MM-DD` (the UTC date of `answeredAt`) and SHALL make no network or AI call.
10. WHEN the Idea or the set of Project_Repo ids of a Project differs from the Idea or Project_Repo ids stored in its Last_Answer, THE Project_Section SHALL keep the Last_Answer visible and SHALL show the line `stale: the idea or the repos changed since this answer.` above it, and WHEN they are equal again THE Project_Section SHALL NOT show that line. Comparison of the Idea SHALL ignore leading and trailing whitespace, and comparison of Project_Repo ids SHALL ignore order.
11. WHEN a new answer is stored for a Project, THE Exhume SHALL replace the earlier Last_Answer and the Project_Section SHALL NOT show the stale line for the new answer.
12. WHEN the selected Project, the Idea or the Question changes while a request runs, THE Project_Section SHALL discard the late answer, SHALL NOT store it as the Last_Answer, and SHALL NOT display it.
13. THE Project_Module SHALL use the Repo_Label of each Project_Repo in the formatted answer, and SHALL print the Repo_Label exactly as it appears in the Assessment.

### Requirement 7: Failure handling
**User Story:** As a developer, I want one clear in-theme line when something fails, so that I know what to do next.

#### Acceptance Criteria
1. IF the AI call fails with an `AutopsyAiError` whose `quotaExhausted` is `true`, THEN THE Project_Section SHALL show the single line `the spirits are resting for today; ask again tomorrow.` and no other failure line.
2. IF the AI call fails with a timeout or any transport error and the error is not an `AutopsyAiError` with `quotaExhausted: true` and does not carry the message `the oracle answered in riddles`, THEN THE Project_Section SHALL show the single line `the crypt did not answer; try again in a moment.` and no other failure line.
3. IF the AI call fails with the message `the oracle answered in riddles`, THEN THE Project_Section SHALL show the single line `the oracle answered in riddles; try a plainer idea or question.` and no other failure line.
4. IF reading localStorage throws or localStorage is unavailable when the start screen loads, THEN THE Project_Section SHALL show only the line `this browser will not keep projects; the app still works.`, SHALL show an empty Project list, and SHALL still allow a new Project to be started for the session.
5. IF writing the Project_Store to localStorage fails (including a quota error), THEN THE Project_Section SHALL keep the change visible on screen until the page is reloaded and SHALL show the single line `this browser will not keep this project; it is lost on reload.`.
6. IF the value stored under `exhume.projects.v1` is null, is not valid JSON, is not an object, has a `version` other than 1, or has a `projects` value that is not an array, THEN THE Project_Module SHALL return an empty list and SHALL leave the stored value unchanged.
7. IF a stored Project has an invalid id, Name, Idea, timestamp or `repos` value that is not an array, THEN THE Project_Module SHALL drop that Project and keep the other valid Projects in their stored order.
8. IF a stored Project_Repo is invalid, has an id that repeats an earlier Project_Repo id in the same Project, or exceeds Max_Project_Repos counted in stored order, THEN THE Project_Module SHALL drop only that Project_Repo and keep the Project with its other fields unchanged.
9. IF only the Last_Answer of a stored Project is invalid, THEN THE Project_Module SHALL keep that Project with all its other fields unchanged and SHALL drop only the Last_Answer.
10. THE Project_Module SHALL validate a stored Last_Answer with the Project_Schema, SHALL keep the first of any Projects that share an id, SHALL keep at most Max_Projects (10) Projects counted in stored order, and SHALL never throw for any stored value.
11. IF any failure in criteria 1 to 10 occurs, THEN THE Project_Section SHALL remain interactive (inputs enabled, existing Projects still selectable) and no uncaught error SHALL reach the page.

### Requirement 8: Project export (ZIP and PDF) and storage round trip
**User Story:** As a developer, I want to take a project out of the browser as a ZIP file or a PDF, so that I keep a copy outside the browser.

#### Acceptance Criteria
1. WHILE the open Project holds at least one Project_Repo, THE Project_Section SHALL show a button `Download project (.zip)` and a button `Save as PDF`, grouped in a row labelled `Take it with you` at the bottom of the open Project, and WHILE it holds none THE Project_Section SHALL show neither button. (Adjusted by Requirement 11.) Each with an accessible name that does not contain "exhume" in any letter case.
2. WHEN the user clicks `Download project (.zip)`, THE Exhume SHALL download exactly one file named `exhume-project-<slug>.zip` with MIME type `application/zip` through the existing Blob download helper, where `<slug>` is the Name lowercased with every run of characters outside `[a-z0-9._-]` replaced by one `-`, trimmed of leading and trailing `-`, and `project` when the result is empty.
3. WHEN the user clicks `Download project (.zip)`, THE Exhume SHALL make zero network requests.
4. THE Zip_Writer SHALL build the archive in the browser with the store method (no compression), a CRC-32 per file, UTF-8 file contents, a fixed timestamp supplied by the caller, and only plain-text and JSON files.
5. THE archive SHALL contain the file `project.json` holding the Project with its Project_Repo snapshots and its Last_Answer, serialized as the Project_Store serializer writes one Project.
6. THE archive SHALL contain the file `answer.txt` holding the formatted answer followed by a blank line and the Disclaimer, or one line saying that no answer exists yet when the Project has no Last_Answer.
7. THE archive SHALL contain one file `repos/NN-owner-repo.txt` per Project_Repo, where NN is the two-digit position of the Project_Repo in `repos` starting at 01, holding a plain-text summary with the Repo_Label, the save date, the vitals, the verdicts of the report, the steps of the report and the Note.
8. THE Zip_Writer SHALL sanitise every file name by lowercasing it and replacing each character outside `[a-z0-9._-]` (other than the `/` of the `repos/` folder) with `-`.
9. WHEN the user clicks `Save as PDF`, THE Exhume SHALL call `window.print()` with the Print_View active, so that the user can choose "Save as PDF" in the browser print dialog, and SHALL make zero network requests.
10. WHILE the Print_View is active, THE Exhume SHALL show only the Name, the Idea, the repo list and the Last_Answer with its Disclaimer of the open Project, and SHALL hide every other element of the page.
11. THE Exhume SHALL keep the output of `buildCryptExport` and the behavior of `Export my crypt` exactly as before this spec, with no `projects` key in the exported file.
12. THE Exhume SHALL provide no control, route or file input that reads an exported file, a ZIP file or a PDF back into the Project_Store or the crypt.
13. THE Project_Module SHALL provide a pure serializer that converts a Project list into the string stored under `exhume.projects.v1`, and a parser that converts that string back into a Project list.
14. FOR ALL valid Project lists, including the empty list, parsing the output of the serializer SHALL produce a list deeply equal to the original, with the same Projects in the same order (round-trip property, verified by a fast-check property test).
15. IF the parser receives a string that is not valid JSON or does not describe a Project list, THEN THE Project_Module SHALL return an empty Project list and SHALL NOT throw.
16. FOR example ZIP inputs that include an empty content, a non-ASCII content and a sanitised folder name, THE Zip_Writer output SHALL be a valid ZIP archive that a small test-only reader in the test file parses back into the same file names and the same contents, with each stored CRC-32 equal to the CRC-32 of the content (example-tested, not a fast-check property).

### Requirement 9: Constraints and non-regression
**User Story:** As the maintainer, I want the feature to stay small and not disturb the rest of the app, so that existing behaviour and tests keep working.

#### Acceptance Criteria
1. THE Project_Module SHALL import nothing from `src/ui`, `src/github` or `src/ai`, SHALL perform no I/O, and SHALL make no clock read and no random call.
2. THE Zip_Writer SHALL import nothing from `src/ui`, `src/github` or `src/ai`, SHALL perform no I/O, and SHALL make no clock read and no random call.
3. WHEN the Exhume sends an LLM request for the Project feature, THE Exhume SHALL send it through `src/ai/provider.ts` and through no other module.
4. THE Exhume SHALL add no backend, no authentication and no new dependency to `package.json` for the Project feature, and the Zip_Writer and the Print_View SHALL add no dependency.
5. THE Exhume SHALL give every new button an accessible name that does not match `/exhume/i`, so that exactly one button on the start screen matches `/exhume/i` (the submit button).
6. THE Exhume SHALL leave the Crypt_Entry format, the storage key `exhume.crypt.v1`, the crypt export output, `runAutopsy`, `askAboutCrypt` and `src/appState.ts` byte-for-byte unchanged.
7. IF a new button breaks an existing test lookup, THEN THE Exhume SHALL change only the broken assertion in that test, and SHALL list the file and test name of every changed assertion in the final summary.
8. THE Exhume SHALL render all Project text as plain text, SHALL use no `dangerouslySetInnerHTML`, and SHALL write all Project copy in a dry, terse, spooky tone with no jokes and no exclamation marks.
9. THE Exhume SHALL change no spec folder other than `crypt-projects`.
10. WHEN any page is displayed, THE Exhume SHALL make each of these Project actions reachable from the header without leaving the app: create a Project, add a repo to a Project, ask a question about a Project, read the answer, download the ZIP and save as PDF. (Adjusted by Requirement 12.)
11. THE Exhume SHALL allow the demo path (create a Project, add two saved repos, ask, read the answer) to be completed across the two pages within the 90-second demo video and without a page reload. (Adjusted by Requirement 12.)

### Requirement 10: Add a repo by URL inside a project
**User Story:** As a developer, I want to paste a GitHub URL inside a project and have the repo analysed and added right there, so that I do not have to analyse and save it to the crypt first.

Notes: Each press of `Add repo` costs up to 4 unauthenticated GitHub requests (vitals, forks for DEAD or DYING repos, `package.json` and related dependency lookups) plus npm registry calls, against the 60 requests per hour limit. The README is not fetched and not sent. `sourceId` rule: URL_Snapshot ids use the prefix `url-`; the existing id pattern `^[A-Za-z0-9-]{1,64}$` accepts `url-` plus a 36-character UUID (40 characters), so the pure module `src/lib/projects.ts` needs no change. A crypt id is a UUID (hex digits and hyphens only) or `<base36 time>-<counter>` (the first segment is never `url`), so the prefix cannot collide with a crypt entry id.

#### Acceptance Criteria
1. WHEN the user opens a Project, THE Project_Section SHALL show the Add_Repo_Row inside Flow_Step 1, above the `Add repos from your crypt` fieldset, with a text input labelled `GitHub repo URL` and a button `Add repo`, each with an accessible name that does not contain "exhume" in any letter case.
2. IF the user presses `Add repo` and `parseRepoUrl` rejects the input, THEN THE Project_Section SHALL show the single line `that is not a GitHub repository URL.`, SHALL make no network request and SHALL leave the Project unchanged.
3. WHEN the user presses `Add repo` with a URL that `parseRepoUrl` accepts, THE Analysis_Module SHALL fetch the vitals with `fetchRepoVitals`, and WHEN the vitals classify as DEAD or DYING THE Analysis_Module SHALL look up living forks with `findForks`, and WHEN the vitals classify as ALIVE THE Analysis_Module SHALL skip the fork lookup and record the fork result `skipped`.
4. WHEN the vitals are available, THE Analysis_Module SHALL measure dependency rot with `findDepRot` and SHALL then call `runAutopsy(vitals, depRot, forkSummary)` exactly once, with no README argument.
5. WHEN the analysis ends with a report, THE Project_Section SHALL add to the open Project one URL_Snapshot with `owner` and `repo` from the parsed URL, `savedAt` set to the analysis time as one ISO 8601 timestamp, `addedAt` set to the time of the add, `note` set to the empty string, `sourceId` set to `url-` followed by a fresh id, and `vitals`, `forks` and `report` set to the analysis results, SHALL set the Project's `updatedAt` to the time of the add, and SHALL persist the Project.
6. THE Project_Section SHALL validate a URL_Snapshot with the same shape and the same read-time validation as a Project_Repo copied from a Crypt_Entry, so that a URL_Snapshot survives a reload.
7. WHEN a URL_Snapshot is added, THE Exhume SHALL leave the crypt, its storage value and its 20-entry cap unchanged.
8. IF `runAutopsy` fails for any reason (quota, timeout, transport or schema), THEN THE Analysis_Module SHALL use the Instrument_Readings_Report as the report of the URL_Snapshot, SHALL return `aiFailed: true`, and THE Project_Section SHALL add the URL_Snapshot and show the single line `added with instrument readings only; the spirits did not answer.`.
9. IF `fetchRepoVitals` fails with a rate limit, THEN THE Project_Section SHALL show the single line `the GitHub ledger is sealed until <time>; try again after then.`, where `<time>` is the locale time string of the reset time, SHALL add no snapshot and SHALL call `runAutopsy` zero times. IF the reset time is not a valid date, THEN THE Project_Section SHALL show `the GitHub ledger is sealed; try again after a while.`.
10. IF `fetchRepoVitals` fails because the repository does not exist, THEN THE Project_Section SHALL show the single line `no such grave: owner/repo was not found.` with the parsed owner and repo, SHALL add no snapshot and SHALL call `runAutopsy` zero times.
11. IF `fetchRepoVitals` fails for any other reason, THEN THE Project_Section SHALL show the single line `could not reach GitHub; try again in a moment.`, SHALL add no snapshot and SHALL call `runAutopsy` zero times.
12. THE Analysis_Module function `analyseForProject` SHALL never throw: every failure of a GitHub, dependency-rot or AI step SHALL become a typed result.
13. WHILE an analysis runs, THE Project_Section SHALL disable the `Add repo` button, show the line `exhuming owner/repo…` in the same progress style as the start-screen progress lines, and keep every other control of the open Project enabled.
14. WHEN an analysis result arrives after the user closed or deleted the Project it was started for, THE Project_Section SHALL ignore the result, SHALL add no snapshot and SHALL show no line for it.
15. WHILE the open Project holds Max_Project_Repos (10) Project_Repo items, THE Project_Section SHALL disable the `Add repo` button and show the line `ten repos is the limit for one project.`, and SHALL make no network request.
16. WHEN the user adds a repo by URL whose `owner/repo` equals, compared case-insensitively, that of a Project_Repo already in the Project, THE Project_Section SHALL add the snapshot and show the `duplicate` tag and count line of Requirement 2, criterion 9.
17. THE Exhume SHALL move `findForks`, `findDepRot` and `findReadme` from `src/App.tsx` into the Analysis_Module with unchanged behaviour, SHALL import them back into `src/App.tsx`, and SHALL leave AppState, the main analysis flow and every existing App test unchanged.
18. THE Analysis_Module SHALL receive its dependencies (`fetchRepoVitals`, `fetchForks`, `fetchDepRot`, `runAutopsy`, a clock and an id generator) as an optional parameter of `analyseForProject`, defaulting to the real functions, so that tests can replace them without module mocks.
19. WHEN the user presses `Add repo`, THE Exhume SHALL send no LLM request except the one `runAutopsy` call through `src/ai/provider.ts`, and SHALL send no README text.
20. WHEN a URL_Snapshot is added successfully, THE Project_Section SHALL clear the URL input.

### Requirement 11: Projects panel layout and guidance
**User Story:** As a developer, I want the projects panel to guide me step by step and show clearly what is missing, so that I always know what to do next.

#### Acceptance Criteria
1. THE Project_Section SHALL show the heading `Projects` and the button `New project` in one header row, with the button at the right of the heading.
2. WHILE the Project_Store holds at least one Project, THE Project_Section SHALL render each Project as a Project_Card showing the Name in bold, a one-line preview of the Idea truncated with a CSS ellipsis, a chip `n of 10 repos`, an answer-status chip, and the buttons `Open` and `Delete` whose accessible names are `Open project <Name>` and `Delete project <Name>`.
3. THE Project_Section SHALL set the answer-status chip to `no answer yet` when the Project has no Last_Answer, to `answered YYYY-MM-DD` (the UTC date of `answeredAt`) when it has a current Last_Answer, and to `stale` when it has a stale Last_Answer.
4. WHEN the user opens a Project, THE Project_Section SHALL show one panel with a header row holding the Name as a heading and the buttons `Edit` and `Close` at the right, and SHALL show no separate paragraph with the Idea.
5. WHEN the user presses `Edit`, THE Project_Section SHALL show a form that edits the Name only.
6. THE Project_Section SHALL show the open Project as four numbered Flow_Step sections in this order: `1. Repos (n of 10)` with n the number of Project_Repo items, `2. Your idea`, `3. Ask the crypt`, and `4. Answer`.
7. THE Project_Section SHALL show in Flow_Step 1 the member list, then the Add_Repo_Row, then the `Add repos from your crypt` fieldset, where each member row shows the Repo_Label, a Status_Badge and `saved YYYY-MM-DD`, the `duplicate` tag where Requirement 2, criterion 9 applies, and a button `Remove` with the accessible name `Remove owner/repo from project`.
8. THE Project_Section SHALL show in Flow_Step 2 the `Your idea` textarea and its `n/1000` counter on the same line as the label, right-aligned.
9. THE Project_Section SHALL show in Flow_Step 3 the `Your question (optional)` textarea with its `n/300` counter, then the Readiness_Checklist of Requirement 3, criterion 4, then the `Ask the crypt about this project` button, with the checklist above the button in document order.
10. WHILE the `Ask the crypt about this project` button has the class `ask-disabled`, THE theme SHALL render it with reduced opacity, the cursor `not-allowed` and dim colours.
11. THE Project_Section SHALL show in Flow_Step 4 the answer `<pre className="project-answer">`, the Disclaimer, the `answered YYYY-MM-DD` line and the stale line as defined in Requirement 6, and WHILE the Project has no Last_Answer THE Project_Section SHALL show the line `no answer yet.` instead.
12. THE theme SHALL give every disabled `button` in the application a visible disabled style (reduced opacity and the cursor `not-allowed`) without changing the style of enabled buttons.
13. THE theme SHALL keep the disabled button text at a contrast ratio of at least 3:1 against the button background, computed with the opacity applied, and `tests/contrast.test.ts` SHALL check this ratio.
14. WHILE the viewport is 360 px wide, THE Project_Section SHALL not cause horizontal scrolling of the page.
15. THE Project_Section SHALL keep the visible focus outline on every control it renders.
16. THE Project_Section SHALL keep rendering every stored value as a text node, SHALL show no ARIA role `alert`, and SHALL give every new button an accessible name that does not contain "exhume" in any letter case.

### Requirement 12: Separate Projects page
**User Story:** As a developer, I want Projects on their own page, so that the start screen stays focused on analysing a repo.

Notes: Routing uses the URL hash and no router library. The title link in the header has the accessible name of the app title; it is a link, not a button, so the count of buttons that match `/exhume/i` stays at one (the submit button). Links do not count toward that rule.

#### Acceptance Criteria
1. THE Route_Module SHALL provide `parseRoute(hash)` that returns `projects` for the hash `#/projects` and `home` for the hashes `''`, `#` and `#/` and for every other string.
2. THE Route_Module SHALL provide `routeHash(route)` that returns `#/` for `home` and `#/projects` for `projects`, so that `parseRoute(routeHash(route))` equals `route` for both routes.
3. WHEN the app loads, THE Exhume SHALL set the Route to `parseRoute(window.location.hash)`.
4. WHEN the browser fires `hashchange`, THE Exhume SHALL set the Route to `parseRoute(window.location.hash)`, and WHEN the app unmounts THE Exhume SHALL remove the `hashchange` listener.
5. WHEN the user presses the browser Back button after moving between the two pages, THE Exhume SHALL show the previous page.
6. WHILE the Route is `home`, THE Exhume SHALL render the analysis form, the examples, the Crypt_List and the Advisor_Panel as before, and SHALL NOT render the Project_Section.
7. WHILE the Route is `projects`, THE Exhume SHALL render the header, a link `Back to start` with the href `#/`, the Project_Section with its own `New project` button visible, and the footer, and SHALL NOT render the analysis form.
8. THE header SHALL show the title on the left as a link with the href `#/`, and on the right a link `Projects` with the href `#/projects`, the button `Add project` and the GitHub icon, on every page.
9. THE Exhume SHALL give every header link and the `Back to start` link an accessible name that does not match `/exhume/i`, except the title link, and SHALL render the title as a link and not as a button.
10. WHEN the user presses `Add project`, THE Exhume SHALL navigate to `#/projects` and request the new-project form through the existing `newProjectRequested` and `onNewProjectHandled` flow, and SHALL NOT reset the analysis state to IDLE.
11. WHEN the user navigates between the pages, THE Exhume SHALL keep the analysis state, so that a result shown on the Home_Page is shown again after the user visits the Projects_Page and returns.
12. WHEN the Projects_Page is entered, THE Exhume SHALL move focus to the `Projects` heading, which has `tabIndex` -1, and SHALL apply no scrolling animation while `prefers-reduced-motion: reduce` is set.
13. THE Route_Module SHALL perform no I/O and SHALL read no `window` value, and the Route_Module SHALL be covered by example tests only, with no additional property-based test.
