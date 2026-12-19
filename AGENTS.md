# SpellFixer contributor guide

## Project goal

Help people improve their spelling and grammar across languages through short practice sessions, clear explanations, and regular review. Text-first sentence correction is currently available in English; word packs, dictation, and self-tests support English, German, and Spanish.

## Key features

- **Text-first practice:** type one corrected or missing word or contraction. Exercises cover spelling patterns, commonly confused words, and apostrophes. Feedback explains the answer and gives a contrasting example.
- **Personalized learning:** daily and skill lessons teach a rule before practice. Spaced review, delayed retries, and a mistake notebook help learners revisit mistakes.
- **Word practice:** difficulty-graded packs, listening drills, repetition, self-tests, and personal word lists. Learners can save their own misspellings with a suggested or manually entered correction. Dictation uses client-side sanoTTS where enabled, with the browser voice as a fallback.
- **Guest and account progress:** guests can practice offline after content is cached. Signed-in learners can sync progress and optionally import guest history. Settings support deleting account data or the entire account.
- **Progress and reminders:** statistics show skill progress, mistakes, streaks, and XP. Leaderboard participation and daily reminders are opt-in. The app can be installed from a supported browser.

## Before making changes

- **Keep the app self-hostable.** Preserve the Docker Compose setup for the frontend, API, and PostgreSQL. Read the relevant setup in [README.md](README.md) before changing deployment or configuration. Keep hosted integrations optional, and document any new settings a self-hoster needs.
- **Respect third-party licenses.** Check the terms for libraries, packages, dictionaries, and other assets you add, update, or redistribute. Preserve required notices and attribution, meet any source-availability obligations, and update [the bundled notices](frontend/public/licenses.txt) and the [README license section](README.md#license-and-dependencies) when applicable. Check what ships in the backend image as well as the browser build.

## Before pushing code

1. Rebuild and start a disposable local stack with `SPELLFIXER_SANO_TTS=1 docker compose up --build` from the repository root. Confirm the frontend loads at `http://localhost:5173` and the API health check responds at `http://localhost:3000/health`. Follow the README's test isolation guidance and use dummy accounts.
2. From `backend/`, run the unit tests (`bun test`) and type check (`bunx tsc --noEmit`).
3. Use **Playwright MCP** to smoke-test the running Docker stack in a fresh browser session. Open Practice, submit an answer, verify the feedback, and exercise the user flow affected by your change.
4. From `e2e/`, run the full automated Playwright end-to-end suite against the Docker stack (`npx playwright test`). See the [README test setup](README.md#test) for browser installation.
5. Fix any failures and rerun the affected checks. Push only once the Docker checks, unit tests, Playwright MCP smoke test, and full end-to-end suite have all passed. A blocked or skipped check does not count as a pass.
