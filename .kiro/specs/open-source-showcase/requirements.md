# Requirements Document

## Introduction
Exhume is open source under Apache-2.0. This spec adds a small bar under the title that says so and links to the repository, an optional GitHub star count, and a footer line that invites contributions. Both are plain text and text links on every screen. There are no logos.

This spec does not change the autopsy flow, the state machine, the AI provider, the schema or any existing spec.

Assumptions:
- The repository is `https://github.com/codergani/exhume`. It is defined once and every other project URL is derived from it.
- The star count costs one extra unauthenticated GitHub request per page load. A failed or rate-limited result is cached too, to protect the 60 requests per hour limit.
- Open question, not resolved here: `CONTRIBUTING.md` does not exist in the repository yet, so the Contributing guide link returns 404 until the owner adds the file.
- No property-based test is added in this spec.

## Glossary

- **Exhume**: The client-side web application described by this spec.
- **Project_Bar**: The UI element directly under the `<h1>EXHUME</h1>` title.
- **Project_Footer**: The UI element at the end of the page.
- **Repo_URL**: The single constant `REPO_URL` in `src/lib/project.ts`, with value `https://github.com/codergani/exhume`.
- **Star_Loader**: The function `getStarCount` in `src/github/stars.ts`.
- **Star_Count**: The integer `stargazers_count` of the repository returned by the GitHub API.
- **External_Link**: Any link in the Project_Bar or the Project_Footer.
- **Screen**: Any of IDLE, every progress stage, RESULTS, FALLBACK, ERROR_GITHUB, ERROR_AI, and the display of a saved sample (case file).

## Requirements

### Requirement 1: Project bar and single URL constant
**User Story:** As a visitor, I want to see that Exhume is open source and where its code lives, so that I can find and star the repository.

#### Acceptance Criteria
1. THE Project_Bar SHALL appear directly after the `<h1>EXHUME</h1>` title and before the tagline.
2. THE Project_Bar SHALL show the text `Open source · Apache-2.0`.
3. THE Project_Bar SHALL show a text link named `★ Star on GitHub` whose href is the Repo_URL.
4. THE Exhume SHALL define the Repo_URL in exactly one constant, and SHALL derive the contributing URL (`${REPO_URL}/blob/main/CONTRIBUTING.md`), the issues URL (`${REPO_URL}/issues`) and the star API URL (`https://api.github.com/repos/codergani/exhume`) from that constant.
5. THE Project_Bar SHALL be neither a heading nor a button and SHALL use no animation.

### Requirement 2: Star count
**User Story:** As a visitor, I want to see the star count when it is available, so that I can judge the project, without ever seeing an error about it.

#### Acceptance Criteria
1. WHEN the Project_Bar is first shown, THE Star_Loader SHALL request the star API URL with the header `Accept: application/vnd.github+json` and without an Authorization header.
2. THE Star_Loader SHALL send at most one request per page load, including concurrent calls and calls after a failure.
3. WHEN the response is 2xx and `stargazers_count` is a non-negative integer, THE Project_Bar SHALL show `★ <count>` with the count as a plain integer without locale formatting.
4. IF the request fails, is rate limited, returns a non-2xx status, returns invalid JSON, or returns a `stargazers_count` that is not a non-negative integer, THEN THE Star_Loader SHALL return `null` and THE Project_Bar SHALL show no star count, no error, no placeholder text and no retry.
5. THE Star_Loader SHALL never throw and SHALL never write to the console.

### Requirement 3: Footer
**User Story:** As a developer, I want a clear invitation to contribute, so that I know how to help.

#### Acceptance Criteria
1. THE Project_Footer SHALL be the last element of the page and SHALL show the sentence `Built with Kiro for Kiroween. Fork it, add a case file, open a PR.`
2. THE Project_Footer SHALL show, after the sentence, a text link named `Contributing guide` to `https://github.com/codergani/exhume/blob/main/CONTRIBUTING.md`.
3. THE Project_Footer SHALL show, after the sentence, a text link named `Issues` to `https://github.com/codergani/exhume/issues`.

### Requirement 4: Link safety, presence and accessibility
**User Story:** As a visitor, I want the links to be safe and always available, so that I can leave the page without risk on any screen.

#### Acceptance Criteria
1. THE Exhume SHALL give every External_Link `target="_blank"` and `rel="noopener noreferrer"`.
2. THE Exhume SHALL show the Project_Bar and the Project_Footer on every Screen.
3. THE Exhume SHALL render the Project_Bar and the Project_Footer outside every stage condition.
4. THE Exhume SHALL use no image, SVG or icon font in the Project_Bar or the Project_Footer; the `★` character is text.
5. WHERE the star count is shown, THE Project_Bar SHALL give it the accessible label `<count> stars on GitHub`.
6. THE Exhume SHALL style the Project_Bar and the Project_Footer with readable contrast using the existing `--crypt-*` variables.
7. THE External_Link names SHALL NOT contain the word "exhume" and SHALL NOT be buttons, so that existing queries for the submit button are unaffected.

### Requirement 5: Constraints and non-regression
**User Story:** As a maintainer, I want this change to stay small, so that the existing behaviour and tests keep working.

#### Acceptance Criteria
1. THE Exhume SHALL add no new package dependencies, no backend and no user accounts.
2. THE Exhume SHALL keep `src/lib/project.ts` free of imports.
3. WHEN the existing test suite is run after this change, THE Exhume SHALL pass all existing tests.
4. THE Exhume SHALL change `tests/App.test.tsx` only by adding one `vi.mock('../src/github/stars', ...)` line and appended tests.
5. THE Exhume SHALL leave the AppState stages, transitions, AI provider, schema and every other spec folder unchanged.
