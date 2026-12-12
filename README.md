# Exhume

[![CI](https://github.com/codergani/exhume/actions/workflows/ci.yml/badge.svg)](https://github.com/codergani/exhume/actions/workflows/ci.yml)

Paste a dead repo. Get an autopsy and a plan to bring it back.

Exhume takes a public GitHub repository that looks abandoned and returns an autopsy (why it died) and a resurrection plan (ordered steps to revive it), in a haunted terminal UI. It runs entirely in the browser: no backend, no accounts.

Built with [Kiro](https://kiro.dev) for Kiroween, category "Resurrection".

## What it does

- **Vital signs**: last push, archived flag, open issues, stars and months since the last push, classified as DEAD, DYING, HIBERNATING or ALIVE. The classification is plain code, not AI.
- **Dependency rot**: checks up to 15 dependencies from the root `package.json` against the npm registry and reports how many major versions behind they are.
- **Living forks**: for a DEAD or DYING repo, lists up to 3 forks that are still alive and newer than the original.
- **README panel**: a cleaned, plain-text excerpt of the README (badges and HTML removed).
- **Autopsy and plan**: one AI call (Gemini through Firebase AI Logic) turns the structured data into a cause of death and 3 to 7 steps. The reply is validated against a schema. If it fails validation, Exhume shows a deterministic fallback report built from the vitals.
- **Export as Kiro spec**: download the plan as `requirements.md` and `tasks.md` and open them in Kiro.
- **My crypt**: save reports in this browser (localStorage, up to 20), add a note, open them later with no network call, and export them as JSON.
- **Ask about my crypt**: compare 2 to 3 saved repos with one question.
- **Projects**: describe what you want to build, add up to 10 saved repos, and ask whether you can start. The answer covers readiness, first steps, what already exists, what fits your idea, what is missing, kinds of repos to check out, and what to know before you decide. Download a project as a ZIP, or save it as a PDF through the browser's print dialog.
- **Saved case files**: a sample report that opens instantly with no network, for demos.

## Quick start

Requirements: Node 24 and npm.

```bash
npm install
cp .env.example .env        # then fill in the four values, see below
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

On Windows, if port 5173 fails with `EACCES`, the system has reserved it. Start Vite on another one:

```bash
npx vite --port 3000 --host 127.0.0.1
```

Without a `.env`, everything except the AI step still works, and the app says which variables are missing.

## Firebase setup (for the AI step)

1. Create a project in the [Firebase console](https://console.firebase.google.com/) and add a **web app**.
2. Open **AI Logic**, click **Get started** and choose the **Gemini Developer API**.
3. Copy the web app config into `.env`:

   ```
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_APP_ID=
   ```

4. In the Google Cloud console, **restrict the API key** to your domains (HTTP referrers, plus `localhost` for development) and to the Firebase AI Logic API.

The Firebase web config is public by design and ends up in the browser bundle. It is protected by the key restrictions above, not by secrecy. Never commit your `.env` file; it is git-ignored.

The model is set in one place, `MODEL_NAME` in `src/ai/provider.ts`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm test` | Run the Vitest suite (example tests plus fast-check property tests) |
| `npm run lint` | Run ESLint |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the built app |

## Deploy to Firebase Hosting

`firebase.json` is included. With the [Firebase CLI](https://firebase.google.com/docs/cli):

```bash
npm run build
npx firebase-tools login
npx firebase-tools use --add      # pick your project
npx firebase-tools deploy --only hosting
```

## 90-second demo

1. Start screen: click the saved case `lanternworks/lantern` (works offline), then **Analyse another**.
2. Paste a dead repo URL and click **Exhume**. Watch the progress lines, vitals, living forks and the plan.
3. Click **Export tasks.md**, then **Save to my crypt**.
4. Save a second repo, then under **Projects** create a project, add both repos, and click **Ask the crypt about this project**.

## Safety and limits

- No source code is sent to the AI: only structured vitals, fork and dependency data, and a README excerpt (as documentation, treated as untrusted).
- Every AI reply is validated with a Zod schema before it is shown. Output is plain text; nothing is rendered as HTML.
- The AI reasons only from the data Exhume collected or you saved. It cannot read code, browse GitHub or verify that suggested repos exist. Verify before you build.
- The GitHub API is used without authentication (60 requests per hour). One analysis uses up to 4 requests.
- Saved data lives in your browser's localStorage only.

## How Kiro was used

The `.kiro/` folder holds the project's steering files (`product.md`, `tech.md`, `structure.md`) and one spec per feature, each with `requirements.md`, `design.md` and `tasks.md`:

`autopsy-core`, `revival-extras`, `readme-explainer`, `readme-cleanup`, `case-files`, `open-source-showcase`, `ui-polish`, `my-crypt`, `crypt-advisor`, `crypt-projects`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, conventions and good first issues. Adding a case file is the easiest first PR.

Please follow the [code of conduct](CODE_OF_CONDUCT.md). Report security problems privately, see [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE)