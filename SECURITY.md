# Security policy

## Reporting a problem

Report vulnerabilities privately through [GitHub security advisories](https://github.com/codergani/exhume/security/advisories/new). Do not open a public issue.

Include what you found, how to reproduce it and what an attacker could do with it. You should get a reply within 7 days.

## Supported versions

Only the latest commit on `main` and the deployed site are supported.

## Scope

Exhume runs entirely in the browser. It has no backend and no accounts, and it stores data only in the browser's `localStorage`.

In scope:

- Text from GitHub (READMEs, descriptions, repo names) or from the AI being rendered as HTML or script.
- Prompt injection that makes the AI reply break schema validation in a harmful way or show links where the app promises none.
- Secrets that end up in the repository or the built bundle.

Not in scope:

- The public Firebase web config (`VITE_FIREBASE_*`). It is meant to be in the bundle. It is protected by API key restrictions and Firebase App Check.
- GitHub API rate limits, and data a user can already see in their own browser storage.
