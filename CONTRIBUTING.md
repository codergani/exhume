# Contributing to Exhume

Thanks for digging in. Fork the repo, make your change on a branch, and open a pull request.

## Setup

```bash
npm install
cp .env.example .env    # optional: only needed for the AI step
npm run dev
```

Before you open a PR, all three must pass:

```bash
npm test
npm run lint
npm run build
```

## Add a case file (good first PR)

Case files are saved sample reports that open instantly with no network call. They live in `src/cases/` as JSON and are picked up automatically.

1. Copy `src/cases/placeholder-lantern.json` to a new file in `src/cases/` with a unique `id`.
2. Fill in `owner`, `repo`, `capturedAt`, `license`, `source`, `vitals`, `forks`, `readme` and `report`.
3. Run `npm test`. `tests/cases.test.ts` checks every case file against the loader and fails on invalid data, secret-looking strings or email addresses.

Rules for case files:

- Use a repository you own, a fictional one, or one whose README license allows redistribution. Record the origin in `source` and `license`.
- Make no invented claims about real third-party repositories.
- No keys, tokens, emails or personal data.
- At most 3 case files are shipped.

## Conventions

- **Specs first**: each feature has a spec in `.kiro/specs/<feature>/` (requirements, design, tasks). Read the steering files in `.kiro/steering/` before larger changes.
- **Pure functions** go in `src/lib/` and import nothing from `src/ui`, `src/github` or `src/ai`.
- **All AI calls** go through `src/ai/provider.ts`, and every reply is validated with a schema.
- **Plain text only**: no `dangerouslySetInnerHTML`, no Markdown or HTML rendering of external text.
- **No new dependencies** without discussing it in an issue first. No backend, no accounts.
- **Tone**: dry, terse, slightly spooky. Errors say what to do next.
- **Accessibility**: keep `prefers-reduced-motion` working, keep text contrast at 4.5:1 or more (`tests/contrast.test.ts` checks the theme).
- **Tests**: Vitest. Add example tests for new behaviour; property tests (fast-check) are used for pure functions where they help.

## Never commit secrets

`.env` and `.env.*` are git-ignored, except `.env.example`, which holds empty values only.

## Pull requests

- Keep one change per PR and link the issue it closes.
- CI runs lint, tests and build on every PR. It must be green before merge.
- Fill in the PR template checklist.

## Good first issues

- **Import**: load an exported crypt (JSON) or project (ZIP) back into Exhume, so users can move between browsers and recover from Safari's 7-day storage cleanup.
- **Storage hint**: a short "Saved in this browser only" line on My crypt and the Projects page.
- **Real case file**: replace the fictional `lanternworks/lantern` case with a real abandoned repo whose license allows it.
- **More ecosystems for dependency rot**: today only the root `package.json` is checked. `requirements.txt` or `Cargo.toml` would be new pure parsers in `src/lib/`.
- **Cleanup**: `src/github/stars.ts` is no longer used and can be removed with its tests.

## Issues

Bug reports and ideas: https://github.com/codergani/exhume/issues. Use the templates.

Security problems go through a private advisory, see [SECURITY.md](SECURITY.md). Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).