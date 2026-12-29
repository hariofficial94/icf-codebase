# Go-live: loading screen (29 Dec 2026)

## What changes
- **Every page:** after signing in, or on reopening a page, a card shows a progress bar, a percentage and the steps being loaded, with a truck driving to the gate. The page opens once its main list is in; smaller lists fill in behind.
- Not shown for the minute-by-minute refresh, or when a session that ran out is signed in again.
- If a request fails, the page opens and shows its usual message. The screen never stays longer than 45 seconds after sign-in.
- **New tab "Load Times":** one line per sign-in or reopen, with how long the page and each request took. Role only, no names. Created by itself on first use; recording stops at 5,000 rows.
- **New Owner dashboard:** the directors' approvals panel now loads at first sign-in, not only after Refresh.
- Unchanged: orders, payments and every other action. This does not shorten the wait itself; the times recorded show where to cut it.

## Files
- New: `loading.html`, `LoadTimes.js`
- Changed: `Code.js`, `auth.html`, `dashboard_beta.html`

## Steps
1. Merge the latest `main` and retest. `clasp push` replaces the whole live project. If maintenance mode is live, start it first and wait for "Safe to deploy".
2. `clasp push`, then `clasp deploy -i <deployment ID> -d "Loading screen"`.
3. Sign in on one page of each role and check that the page opens. Then check that "Load Times" has new lines.
4. Sign in to the new Owner dashboard as a Director: the approvals panel shows without pressing Refresh when something is waiting.
5. Staff get it when they next reload.

## Going back
`clasp deploy -i <deployment ID> -V <previous version>`. The "Load Times" tab can stay or be deleted.
