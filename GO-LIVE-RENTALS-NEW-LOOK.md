# Go-live: Rentals page, new look (1 Jan 2027)

The Rentals page (`?page=rental`) now has the look of the CRE and Accounts beta pages. It **replaces** the first layout; there is no separate beta address. HK decided this on 1 Jan 2027 because rental work hadn't started. Every existing link and email opens the new page.

## What changes
- Top bar, dark by default with the light switch (one setting shared with the beta pages).
- Lists show in columns on a computer. A rental, or the new-rental form, opens in a panel from the right; on a phone it fills the screen.
- Clicking outside the panel or pressing Esc closes it, unless something has been typed or picked in it. **Back** always closes it.
- Change PIN, Sign out and the page links are in the menu behind the initials.
- Fixed: “Send it back to the CRE” and “Put on standby” no longer trigger each other.

Steps, wording, who sees what, and everything saved are the same.

## Setup
None: no new columns, settings or menu steps. Merge the latest `main`, `clasp push`, then a new version of the live deployment.

## Check after deploying
1. Open `?page=rental` as Admin, CRE, Accounts and Ops.
2. Run the one-rental test in `GO-LIVE-RENTALS.md` (step 7) with a **“Test Customer …”** name, then **ICF Admin → Delete rental test entries**.

## If something goes wrong
Deploy → Manage deployments → previous version. This takes back everything in that version, not only this page. The data isn't affected.
