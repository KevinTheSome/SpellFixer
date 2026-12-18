# Contributing to SpellFixer

## Getting started

1. Clone [KevinTheSome/SpellFixer](https://github.com/KevinTheSome/SpellFixer).
   You'll need write access to the repository to push your branch.

   ```sh
   git clone https://github.com/KevinTheSome/SpellFixer.git
   cd SpellFixer
   ```

2. Create a branch from the latest `main`. Replace `my-change` with a short
   name for your change.

   ```sh
   git fetch origin
   git switch -c my-change origin/main
   ```

3. Make your changes. See the [project layout](README.md#layout) and
   [local setup](README.md#run-locally-no-docker) if you need help getting
   the app running.

## Validate before pushing

You'll need Docker with Compose, Bun, Node.js with npm, and access to
Playwright MCP. Follow the regression isolation guidance at the end of the
[README](README.md#important-behaviors): use a disposable stack and dummy
accounts.

1. From the repository root, rebuild and start the stack with
   `docker compose up --build`. Leave it running. Verify that the
   [frontend](http://localhost:5173) loads and the
   [API health check](http://localhost:3000/health) returns `{"ok":true}`.
2. In another terminal, run the backend unit tests and type check:

   ```sh
   cd backend
   bun install
   bun test
   bunx tsc --noEmit
   ```

3. Use **Playwright MCP** to open the running app in a fresh browser session.
   Open **Practice**, submit an answer, verify the feedback, and try the user
   flow affected by your change.
4. With the stack still running, run the full end-to-end suite. From the
   repository root:

   ```sh
   cd e2e
   npm install
   npx playwright install chromium  # First time only
   npx playwright test
   ```

   See the [README test section](README.md#test) for more details.

5. Fix any failures and rerun the affected checks. Push only after every
   required check passes; blocked or skipped checks don't count as passes.

## Push and open a pull request

1. From the repository root, stage only the files you intend to submit,
   review the staged changes, and push your branch to GitHub. Replace
   `path/to/changed-file` and use the branch name you chose above.

   ```sh
   git add path/to/changed-file
   git diff --cached
   git commit -m "Describe your change"
   git push -u origin my-change
   ```

2. On [KevinTheSome/SpellFixer](https://github.com/KevinTheSome/SpellFixer),
   go to **Pull requests → New pull request**. Set the base branch to `main`
   and the compare branch to your branch (`my-change` in the example).
3. Create the pull request with a short summary of what changed, why, and
   which checks passed. Link the related issue if there is one.
