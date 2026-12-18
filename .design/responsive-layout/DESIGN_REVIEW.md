# SpellFixer responsive layout review

**Direction:** Functional, notebook-style layout. Keep the exercise prominent, adapt navigation to the available space, and use the learner’s theme for the dashboard. Reviewed against the redesign request on December 18, 2026.

## Result

- **Navigation** is a side rail on desktop and a single row of bottom tabs on smaller screens. At tablet widths, Practice can put resources alongside the exercise while keeping the bottom tabs. On phones, **Resources** opens the word packs, daily lesson controls, skills, and word-list manager.
- **Practice** keeps the mode selector, page navigation, and resources anchored when modes change. The introductory content, active exercise, and feedback use the same workspace. Account actions are under **Account**; **clear stats** is in the footer.
- **Statistics** shows a 182-day practice calendar with active days and current and best streaks. The calendar keeps its six-month window while the bar chart and detailed statistics respond to the day, week, or month filter. Exact counts are available under **Daily activity details**. Light and Forest captures use the same layout and different theme colors.

## Lighthouse

Lighthouse 13.9.0, using the production build on the disposable local Docker stack. Each report includes a cold Practice navigation, a timespan switching through all five Practice modes with the selector focused, and a Statistics snapshot.

| Report | Cold-load CLS | Mode-switch CLS | Performance (cold) | Accessibility (Practice / Statistics) |
|---|---:|---:|---:|---:|
| [Mobile · 375×812](lighthouse/mobile.html) | 0.000 | 0.000 | 100 | 100 / 100 |
| [Desktop · 1280×800](lighthouse/desktop.html) | 0.000 | 0.000 | 100 | 100 / 100 |

The browser’s layout-shift observer also recorded zero entries during both mode-switch timespans. Earlier runs identified movement in the form, word-list controls, and footer; the final run used the rebuilt layout with those fixes. The local navigation SEO score was 91, with a `robots.txt` audit finding. These are local lab results.

## Verification

- 90 Chromium end-to-end tests passed against an isolated Docker frontend, API, and disposable database. Responsive checks covered 320–1920px and a 568×320 landscape viewport. The backend ran in `Europe/Berlin` for the calendar-day DST regression.
- The responsive shell, Practice mode controls, and Statistics period/calendar tests also passed in Firefox and WebKit (three per engine).
- Frontend production build, backend type check, all 18 backend unit tests, and the Docker API health check passed.
- Playwright MCP smoke tests exercised answer submission and feedback, pack selection, opening a daily lesson, calendar details, the hourly chart, Spanish at 320px, and a custom accent and font persisting after reload.
- No blocking visual findings remained in the captured states. The reports do not measure layout shifts on real devices, and automated accessibility scores cover the audited screens.

## Screenshots captured

Full-page captures in [`screenshots/`](screenshots/) cover Practice, My words, Test, Statistics, and Settings in Light and Forest at 375×812, 768×1024, and 1280×800. Statistics captures use sample practice history to show the populated charts.

| View | Representative captures |
|---|---|
| Practice | [Mobile](screenshots/practice-light-mobile-375.png) · [Tablet](screenshots/practice-light-tablet-768.png) · [Desktop](screenshots/practice-light-desktop-1280.png) |
| Practice interaction | [Resources](screenshots/practice-resources-mobile-375.png) · [Answer feedback](screenshots/practice-feedback-mobile-375.png) |
| My words | [Mobile](screenshots/words-light-mobile-375.png) · [Tablet](screenshots/words-light-tablet-768.png) · [Desktop](screenshots/words-light-desktop-1280.png) |
| Test | [Mobile](screenshots/test-light-mobile-375.png) · [Tablet](screenshots/test-light-tablet-768.png) · [Desktop](screenshots/test-forest-desktop-1280.png) |
| Statistics | [Mobile](screenshots/statistics-light-mobile-375.png) · [Forest tablet](screenshots/statistics-forest-tablet-768.png) · [Desktop](screenshots/statistics-light-desktop-1280.png) |
| Settings | [Forest mobile](screenshots/settings-forest-mobile-375.png) · [Tablet](screenshots/settings-light-tablet-768.png) · [Desktop](screenshots/settings-light-desktop-1280.png) |
