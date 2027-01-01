# Go-live: Rentals page in the beta look (1 Jan 2027)

## Where
`?page=rental-beta`. Same staff code and PIN as the classic Rentals page, which stays untouched at `?page=rental`. Links in emails and on the other pages still open the classic page until the beta replaces it.

## What changes
- The CRE / Accounts beta look: top bar, dark by default with the light switch (one setting shared by all beta pages).
- Lists show in columns on a computer. A rental, or the new-rental form, opens in a panel from the right; on a phone it fills the screen.
- Clicking outside the panel or pressing Esc closes it, unless something has been typed or picked in it. **Back** always closes it.
- Change PIN, Sign out, the page links and “Switch to classic Rentals page” are in the menu behind the initials.
- “Send it back to the CRE” and “Put on standby” no longer trigger each other. On the classic page the two buttons share an ID, so using one also tries the other; the server refuses it and a false error shows.

Steps, wording, who sees what, and everything saved are the same as on the classic page.

## Setup
None: no new columns, settings or menu steps. Merge the latest `main`, `clasp push`, then a new version of the live deployment.

## Check after deploying
1. Open `?page=rental-beta` as Admin, CRE, Accounts and Ops: the tiles match the classic page.
2. Run the one-rental test in `GO-LIVE-RENTALS.md` (step 7) on the beta page with a **“Test Customer …”** name, then **ICF Admin → Delete rental test entries**.

## If something goes wrong
Use `?page=rental`; both pages work on the same data.
