# Go-live: no more ₹0 orders by accident (29 Dec 2026)

## What changes
- A new order can't be saved with an order value of 0, or without a value. The CRE is told to enter the full value and put 0 only in the advance.
- For an order that really is free, the CRE ticks **No charge** and gives a reason. Standard orders only; no advance allowed. Accounts sees the reason before verifying.
- Works on both CRE pages (new and classic), and the server checks it too.
- One new Tracker column at the end, **No Charge Reason**. The app adds it by itself.
- Unchanged: orders already in the tracker, including the six logged at ₹0 in September.

## Files
`Code.js`, `cre_beta.html`, `index.html`, `accounts_beta.html`, `accounts.html`

## Steps
1. Merge the latest `main`, then `clasp push` (it replaces the whole live project).
2. `clasp deploy -i <deployment ID> -d "Order value can't be 0"`.
3. On the New PO form, enter 0 as the order value: the "No charge" box appears and the order is refused without it. Don't save a test order.
