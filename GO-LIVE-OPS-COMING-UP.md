# Go-live: Ops sees orders not yet verified, and can nudge Accounts (9 Dec 2026)

## What changes
- **Ops beta page:** a new first tile, **Coming up – with Accounts**. It lists every order the CRE has logged that Accounts hasn't verified yet (Flipkart orders aren't included, because they skip Accounts).
  - **Each card shows:** customer, location with pincode, wanted-by date, priority, CRE, products and quantities, and how long it has been with Accounts. It also flags orders that have a factory specification.
  - **Not shown:** amounts, the Internal PO, the CRM PO and the pick-up button. Those still start only when Accounts verifies and the order moves to New orders.
- **Nudge Accounts:** a button on each card, and on the order sheet.
  - It emails the active Accounts staff that Ops is waiting.
  - If the CRE hasn't uploaded the CRM PO or customer PO (which is what stops Accounts verifying), the CRE gets an email too, and the card says "Held up by the CRE".
  - One nudge per order every 2 hours. The card shows who nudged and when.
- **Accounts beta page:** a nudged order goes red, moves near the top of the list, and reads "Ops is waiting on this (Manoj, 10:05) · Verify the payment".
- **Unchanged:** the order flow itself. Ops still can't do anything on an unverified order.

## Files
- New: `OpsIncoming.js`
- Changed: `Code.js` (API wiring), `AccountsBeta.js`, `accounts_beta.html`, `ops_beta.html`

## Steps
1. `git pull`, then `clasp push`. Nothing changes in the sheet: no new columns, tabs or settings. Nudges are kept in the script's properties.
2. `clasp deploy -i <deployment ID> -d "Ops: coming up + nudge Accounts"`.
3. Test:
   1. Log a "Test Customer …" order as a CRE.
   2. As Ops, check it appears under **Coming up** and tap **Nudge Accounts**.
   3. As Accounts, check the order shows as "Ops is waiting".
   4. Verify it, and check it leaves Coming up and appears under New orders.
