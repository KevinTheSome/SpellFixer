# SpellingImprover9000

## Warning this whole project is "vibe-coded"
The only human writen line of code.

A spelling practice app for words learners already know. New profiles start in
**Word spelling**; existing drill preferences are preserved. Practice uses
English, German or Spanish meaning cues, optional dictation, and personal words.
**Grammar & usage** keeps English sentence exercises available separately.
Guests can practise offline after content is cached; accounts sync progress.

## Privacy and licensing

The app links to its Privacy Policy, Notice at Collection and Terms of Use in
English. Guest-history import, public leaderboard participation
and push reminders are optional. Both leaderboard API variants exclude
accounts that have not opted in, including existing accounts after upgrade.

### Before publishing the hosted app

Set these public frontend build variables in the hosting dashboard (or in
`frontend/.env.local` for a local build), then rebuild the frontend:

| Variable | What to provide |
| --- | --- |
| `VITE_LEGAL_OPERATOR` | Legal name and contact address of the operator/data controller. |
| `VITE_PRIVACY_EMAIL` | A monitored private inbox for privacy and support requests. Never send users to public GitHub issues for these requests. |
| `VITE_PRIVACY_HOSTING_EN` | Hosting/database providers and regions, log and backup retention, and any international transfer safeguards and how to obtain a copy. |

Review the notice against the actual deployment before publishing it. List any
CDN, security proxy or other traffic-protection provider and its request-log
retention. Confirm which laws apply, provider data-processing terms and transfer safeguards, any
required representative or DPO details, and past-12-month California
collection, disclosure, sale or sharing practices where applicable. Add any
additional required request channels; verify requests without asking for
passwords or session tokens. Assign someone to handle access, correction,
portability, objection and deletion requests within the applicable deadlines.
Record responses, enforce retention for logs and backups, and have a process
for handling children’s data and security incidents. Review the policy at least
annually and whenever data uses change. The repository cannot verify these
operator obligations or certify a deployment’s compliance.

### License and dependencies

SpellFixer’s original source is [MIT licensed](LICENSE). The browser build
includes [license notices](frontend/public/licenses.txt). Dependencies,
third-party assets and trademarks keep their own terms:

| Locked dependency or tool | License |
| --- | --- |
| `dictionary-de` 3.0.0 | Dictionary data: GPL-2.0 or GPL-3.0; wrapper: MIT |
| `dictionary-en` 4.0.0 | MIT and BSD notices |
| `dictionary-es` 4.0.0 | Dictionary data: GPL-3.0, LGPL-3.0, or MPL-1.1; wrapper: MIT |
| `web-push` 3.6.7 | MPL-2.0 |
| `nspell`, `vue`, `vite`, Vue tooling, and direct `@types/*` packages | MIT |
| `typescript`, `@playwright/test` | Apache-2.0 |
| Optional `sanotts-web` 0.4.0, Piper/eSpeak NG runtime, and sanoTTS nano models | GPL terms; see [optional speech assets](#enable-sanotts) |

The installed transitive packages checked also use MIT, ISC, BSD, Apache-2.0
or MPL-2.0. The dictionary files are installed separately on the server and
are absent from the source checkout and browser build. If you distribute a
backend image containing those packages, retain their notices and satisfy the
applicable GPL and MPL license and source-availability obligations, along with
those of the base image. The MIT grant only covers the original project
material.

## Word spelling

- **Short review sessions:** bring back saved misspellings, personal words, and
  words missed in practice. Repeating the same spelling error across different
  days raises a word’s priority.
- **Study, hide, spell:** study the whole word in a short example, then try it
  again from memory. Study and immediate retries do not count as independent
  spelling. Skip an unfamiliar word without scoring it.
- **Progress:** track the first independent spelling answer seven or more days
  after a mistake and whether the same spelling error returned. New-word checks
  are reported separately and use reserved words that follow a practised pattern.
- **Content:** add reviewed prompts, pronunciation contrasts, and new-word
  checks in `backend/content/word-spelling.json`. Keep IDs stable for unchanged
  exercises and use different IDs for materially changed prompts or answers.

## English sentence practice

- **42 exercises, three skills:** common spelling patterns, confusing words,
  and apostrophes/contractions. Correct a marked word or type a missing word;
  no audio or answer-choice buttons are required.
- **Teach, then apply:** daily and skill lessons introduce one rule with two
  examples before practice. Answers receive a correction, an explanation and
  a contrasting example. British `colour` and American `color` are both accepted
  in the relevant exercise; typographic apostrophes are accepted, but meaningful
  punctuation and explicitly tested capitalization are not ignored.
- **Personalized sessions:** eight main questions mix due reviews, weak skills
  and fresh examples. Up to two missed questions return after two intervening
  questions, without replacing the main questions. Later mistakes stay due for
  a future session. Reviews retain the existing 10-minute / 1 / 3 / 7 / 14-day
  schedule; assisted answers never establish mastery.
- **My mistakes:** Statistics includes actual submitted mistakes, their corrected
  words, and exercise explanations, with a practice action. A revealed notebook
  answer is assisted study when practised again. Skill progress uses up to the
  latest 20 independent answers per skill within the selected statistics period;
  remembering an item does not prove mastery of a whole skill.
- **Persistence:** public lesson content is cached after download; guest and
  account answer histories remain separate. Account sync, guest import, resets
  and deletion use the existing ledger. Exercise IDs distinguish contexts with
  the same target word. XP remains limited to one award per word per day.

Curriculum lives in `backend/content/en/practice.json` and is served publicly by
`GET /api/curriculum`. Exercise IDs identify immutable prompts: give a materially
different prompt or answer a new ID. Every exercise targets one real word or
contraction; whole sentences are never added to a user's word bank. The server
resolves IDs and grades against its own content, not client-provided answer keys,
variants, skill labels or scores. No new dependencies are needed; backend startup
applies additive schema changes. Free-form writing grading and diagnostic placement are not included.

## Layout

| Path | What |
| --- | --- |
| `backend/` | Bun + Postgres API. Serves packs, auth, words, attempts, stats |
| `backend/content/<locale>/packs/*.json` | Word packs (the actual curriculum) |
| `frontend/` | Vue 3 + TypeScript + Vite SPA |
| `e2e/` | Playwright tests, run against the docker stack |
| `docker-compose.yml` | Postgres (:5432) + backend (:3000) + frontend (:5173) |

### Source structure

- `frontend/src/App.vue` is the shared shell; `pages/` contains Practice, My words, Test, Statistics and Settings.
- `frontend/src/components/` holds the header/account menu and reusable word manager. Shared styles live in `styles/app.css`.
- `frontend/src/composables/` separates theme, audio, self-test and statistics logic. `createSpellingApp.ts` coordinates practice, accounts and learning sync; `appContext.ts` shares that single instance so navigating does not reset progress. Translations live in `i18n.ts`.
- `backend/src/index.ts` starts Bun; `app.ts` dispatches requests and guards protected routes. `routes/` contains auth, account deletion, learning, words and statistics; `content.ts` serves packs and curriculum and `http.ts` holds request/response helpers.

## Run locally (no docker)

You need Postgres running locally (or `docker compose up db`), plus
[Bun](https://bun.sh) for the backend:

```sh
cd backend
bun install
bun src/index.ts        # or: bun --watch src/index.ts
```

`DATABASE_URL` defaults to `postgres://app:app@localhost:5432/app` — make sure
a database exists there (compose's `db` service uses user/password/db `app`).

Frontend needs Node:

```sh
cd frontend
npm install
npm run dev             # vite dev server (proxies to VITE_API_URL or localhost:3000)
```

Open the vite URL. Guest mode works without the backend except packs and curriculum,
which are fetched from `VITE_API_URL` (default `http://localhost:3000`).

## Run with docker

```sh
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:3000 (`/health` for a quick check)

Notes:

- The backend image bakes in `backend/content` (`COPY content`), so after
  changing packs you must rebuild (`up --build`), not just restart.
- `VITE_API_URL` is baked into the frontend at build time (compose sets it to
  `http://localhost:3000`).
- The Postgres data lives on the `pgdata` volume and survives rebuilds.
  `docker compose down -v` deletes it by design.

### Enable sanoTTS

SpellFixer can synthesize English, German and Spanish on the learner’s device.
The first voice needs about **12.3 MB** of runtime and model data; additional
languages add about **214 KB** each when the runtime is already installed. No
voice is downloaded until the learner accepts. Settings can test, update or
remove voices. Installed voices work offline while the app is available on
the device. During setup, on unsupported devices and on synthesis failure,
SpellFixer tries a language-matched built-in browser voice.

For private testing or after clearing the distribution requirements below:

```sh
SPELLFIXER_SANO_TTS=1 docker compose up --build
```

For a static build, set `SPELLFIXER_SANO_TTS=1` when running `bun run build`
in `frontend/`. For local development, run
`SPELLFIXER_SANO_TTS=1 bun run prepare:speech` once before starting the dev server.
The build retrieves pinned assets from npm and Hugging Face and verifies them.
Publish the entire `dist/` output, including `/speech/`, over HTTPS
(localhost is supported for development). Serve `.wasm` as
`application/wasm`, JavaScript as JavaScript, and missing speech assets as 404.
For deployments with a Content Security Policy, allow same-origin fetches,
`blob:` in `worker-src` for the verified offline worker, and `'wasm-unsafe-eval'`
in `script-src`. Browsers can drop cached assets under storage pressure; users
can reinstall them in Settings.

**Distribution gate:** `SPELLFIXER_SANO_TTS` is off by default. Before enabling
it on a public site or distributing an enabled image, verify redistribution
terms for the exact voices, determine the obligations for the combined
frontend, and publish the required notices and complete corresponding source
for what you ship (including the phonemizer, build scripts and any modifications),
or obtain applicable alternative terms. See [the bundled notices](frontend/public/licenses.txt)
for pinned upstream references. The default build uses built-in device speech.

The legacy word-by-word audio endpoint and recording generator are retired.
Old local `backend/content/<locale>/audio/` folders can be deleted; Docker
excludes them automatically.

## Host on Render and install on Android

1. Create a [Neon](https://neon.com/) project on its free plan. Copy the **direct**
   Postgres connection string from **Connect** (turn off connection pooling).
   Keep the TLS parameters in the URL. The API creates its tables on startup.
   To keep existing account history from another database, restore a backup
   into Neon before connecting the app. A new database starts empty.
2. Push this repo to GitHub. In Render, choose **New → Blueprint**, select the
   repo, and apply [`render.yaml`](render.yaml). Enter the Neon URL as
   `DATABASE_URL` and `https://spellfixer-api.onrender.com` as `VITE_API_URL`.
   If Render assigns a different URL, update `VITE_API_URL` on the **static
   site** and redeploy it. Check the API URL plus `/health` for `{"ok":true}`.
   Keep `DATABASE_URL` on the API service only.
3. Open the static site's HTTPS URL in Chrome on Android and use **⋮ → Install
   app** (or **Add to Home screen → Install**).

The static site and API use Render's free tiers; Neon persists the account
data. The free API can take about a minute to wake after inactivity.

## Protect a public deployment

The API has [request budgets and resource limits](backend/README.md#api-limits).
The browser waits before retrying throttled sync and keeps pending answers on
the device. Health checks and CORS preflights remain available while requests
are being throttled.

- Set up upstream DDoS protection for public sites, including the API. On
  Render, see its [DDoS protection documentation](https://render.com/docs/ddos-protection).
  For a public self-host, use a protected reverse proxy or CDN with connection,
  request-size and rate limits. Restrict access to the origin and database;
  publishing an alternate API address can let traffic bypass the proxy.
- With no proxy setting, SpellFixer keys IP limits by the immediate connection
  address. Set the API's `TRUSTED_PROXY_IP` only when that exact address belongs
  to a proxy you trust and the proxy **replaces** `X-Real-IP` with one verified
  client IP. Strip incoming `X-Real-IP` and do not pass through arbitrary
  forwarding headers. Invalid or missing forwarded addresses use the proxy's
  address. If your host cannot guarantee this configuration, leave the setting
  unset and enforce per-client limits at the edge; clients behind the same
  proxy or shared connection may share an application bucket.
- The default Compose setup is for local development. Keep the API reachable
  through the production proxy only. Check normal sign-in and sync traffic
  before tuning thresholds. If you run multiple API instances, coordinate
  limits at the edge; each application's counters are local and reset on restart.

## Enable daily notifications

This is optional. The installed app works before push is configured.

1. In `backend/`, run `bun install` and `bunx web-push generate-vapid-keys`.
   In the Render **API service**, set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
   and `VAPID_SUBJECT` (for example `mailto:you@example.com`, using your email).
   Keep the same keys across redeploys. Generate a separate secret with
   `openssl rand -hex 32`, then set it as `REMINDER_JOB_SECRET` on the API.
2. In GitHub **Settings → Secrets and variables → Actions**, add the same
   `REMINDER_JOB_SECRET` as a repository **secret** and the API's HTTPS URL
   as a repository **variable** named `REMINDER_API_URL`. The
   **Send practice reminders** workflow must be on the default branch. It
   runs hourly, or you can run it manually from the Actions tab.
3. Sign in to SpellFixer on the phone, go to **Settings → Daily practice
   reminder**, choose a local time, and allow Chrome notifications when you
   save. There is one receiving device per account; saving from another
   device moves reminders there.

The workflow sends at most one reminder per local day when there is no synced
practice that day. Delivery is approximate: the next hourly run checks for
reminders, and GitHub can delay runs or pause them on inactive public repos.

## Test

Backend unit tests + typecheck (no network):

```sh
cd backend
bun test
bunx tsc --noEmit
```

End-to-end (needs an isolated Docker stack built with `SPELLFIXER_SANO_TTS=1`
on :3000/:5173):

```sh
cd e2e
npm install
npx playwright install chromium   # first time only (browsers)
npx playwright test
```

What’s covered:

| File | What |
| --- | --- |
| `tests/drill.spec.ts` | Word drill works (Listen → type → score); sequential mode advances in list order; random mode advances to a different listed word; stats record correct + wrong attempts (header counts, accuracy, per-word details) |
| `tests/spelling.spec.ts` | Backend health, guest drill feedback, register/login/logout, word list management |
| `tests/features.spec.ts` | Drill-mode picker + weakest-mode lock, hint skips scoring, stats grouped by language/difficulty, pack API serves hints |
| `tests/audio.spec.ts` | Legacy endpoint removed, first-download consent, device voice fallback, integrity failure/retry, and real three-language offline playback |
| `tests/wanted-features.spec.ts` | Dark themes, full-width responsive statistics, shared date filters, personal-word persistence and account isolation |
| `tests/regressions.spec.ts` | Mocked-API checks for safe resets, tab isolation, login recovery, sync limits, weakest mode, test loading and DST |
| `tests/api-regressions.spec.ts` | Password/logout handling, retired score writer, event ordering, concurrent reset/sync and calendar-day streaks |
| `tests/page-state.spec.ts` | Shared shell/preferences and unfinished practice, tests, word forms and statistics periods survive page changes (mocked API) |
| `tests/account-deletion.spec.ts` | Password checks, confirmation/cancellation, failed deletes, complete account/data erasure, session revocation, concurrent writes and guest-data preservation |
| `tests/writing-practice.spec.ts` | Fresh-profile text-first practice, explanations, micro-lessons, bounded delayed retries, mistake notebook, navigation, offline content, spelling variants and guest-to-account import (mocked API) |
| `tests/learning-logic.spec.ts` | Client/server writing-grade parity, exercise identities, skill evidence, balanced lesson selection, non-destructive retries and legacy learning/sync logic |

Existing browser drill tests explicitly start with a saved mode;
word-spelling tests use a fresh profile to verify the new default.

The drill and self-test suites use a test-only device voice to observe the
hidden word without relying on network requests or installed OS voices.

## Language packs

Packs live at `backend/content/<locale>/packs/*.json` and are served as-is:

- `GET /api/packs` → `[{ id, locale, name, count, minDifficulty, maxDifficulty }]`
- `GET /api/packs/:locale/:name` → word entries

Three tiers per language, matching the app’s difficulty bands:

| Pack | Stars | en | de | es |
| --- | --- | --- | --- | --- |
| `starter.json` | ★1–2 | 105 | 55 | 59 |
| `intermediate.json` | ★3–4 | 75 | 50 | 46 |
| `expert.json` | ★5 | 48 | 30 | 30 |

Entry schema (`difficulty` 1–5, rest optional except `word`/`locale`):

```json
{ "word": "accommodate", "locale": "en", "syllables": ["ac","com","mo","date"],
  "tags": ["double-consonant"], "difficulty": 3, "hint": "2 c's, 2 m's" }
```

Conventions: entries are sorted by (difficulty, word length, alphabet) so each
pack ramps up; a pack’s words must stay inside its star band. Adding a pack is
just adding a file — the backend discovers it on `/api/packs` automatically.

## Important behaviors

- **My words:** add words in English, German or Spanish; confirm unusual spellings.
  Guest words stay on this device; account words are saved to the backend.
  “Practice these words” switches from a pack to your saved list.
- **Your missspells:** enter a typo in Practice, choose a suggested correction
  or type your own, then save it to My words. The mode drills only the words
  you added this way. Suggestions use the app server's English, German and
  Spanish dictionaries; guest users can still add a correction manually offline.
- **Statistics:** the top Day / Week / Month control filters all sections, including
  the leaderboard. Week and month mean the last 7 and 30 local calendar days.
  The main header still shows lifetime progress; review status retains earlier learning evidence.
- **Themes:** Settings includes Navy and Forest dark presets alongside the existing themes.
- **Guest vs account:** guest progress stays in `localStorage`; logging in uses
  a separate server-synced account ledger. Registration can import guest words,
  answers and tests without deleting the guest copy on this device.
- **Multiple tabs:** learning saves use the browser's Web Locks API on HTTPS or
  localhost. Answers and completed tests are merged by ID, and guest totals are
  derived from that history. A guest reset invalidates older tab snapshots.
- **Save failures:** device-save errors remain visible even when online sync also
  fails. Retry saves to the device before trying the network, so freeing storage
  works while offline.
- **Account cache identity:** server-issued `learningKey` values identify account
  histories, not usernames. Clear stats and Delete data replace that key; old
  uploads are rejected. Username-only account caches and old account test summaries
  are kept on the device, with a warning, but are never silently uploaded to an
  account whose original identity cannot be established.
- **Upgrade together:** rebuild the backend and frontend, then reload existing tabs.
  The backend adds `users.learning_key` without deleting history. Auth and `/api/me`
  return `learningKey`, and `POST /api/learning` requires it. Clear stats returns
  a new key; older clients must reload before syncing. Guest history is preserved.
- **Audio fallback:** if sanoTTS is unavailable, the browser tries its built-in
  voice. If neither can speak the word, the learner can skip in Practice or
  end a dictation test without recording a score.
- **Hints are unscored:** showing a hint excludes that attempt from stats.
- **Weakest-first mode** unlocks after spelling over half the pack at least once.
- **Reset settings** changes appearance and app language only. **Clear stats** separately deletes learning history, tests, activity and XP.
- **Account deletion:** signed-in Settings includes **Delete data** (saved words, answers, tests, activity and XP; account kept) and **Delete account** (account and all its data). Both require the current password and explicit confirmation. Deletion is permanent; the current browser's account cache is cleared, but guest data and offline copies on other devices are not erased. Data deletion rotates the current session and signs out other sessions so stale uploads cannot immediately restore deleted progress.
- **Deletion API:** `DELETE /api/account/data` and `DELETE /api/account` accept `{ "password": "current password" }` with Bearer authentication. The former returns a replacement `{ token, username, learningKey }`; the latter revokes every session. Writes are serialized with deletion and recheck the session and learning key after acquiring the learner lock.
- **Answer limits:** new answers are limited to 200 characters. Older oversized answers and tests that depend on them stay on this device, with a warning; they do not block other uploads.
- **Account tabs:** each open tab keeps its own credentials and does not adopt another tab's login. Logging out still revokes that session on the server.
- **Attempt API:** `POST /api/attempts` is retired (HTTP 410). Submit answer events through `/api/learning`; client-supplied scores are not accepted.
- **Historical streaks:** complete answer ledgers are ordered by original answer time. Mixed legacy histories without event timestamps keep their recorded timestamps rather than inventing historical dates.

Run regressions only against a disposable, isolated stack with dummy accounts, no external network, an allowlisted environment, read-only source/toolchain, scratch-only writes, and CPU/memory/process/file-size/disk/time limits. API tests create disposable users and clear only their progress. Repeat the calendar-day API check with the backend's `TZ=Europe/Berlin`; changing the browser timezone alone does not cover the backend.
