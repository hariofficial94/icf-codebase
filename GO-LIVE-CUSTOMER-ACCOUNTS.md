# Go-live: customer accounts, view only (Dec 2026)

## What changes
- **New page `?page=customers`** for Accounts, Directors and Admin. It lists every customer account with what is due on orders, older dues, money held for them, and the total. Opening one shows its unpaid bills, oldest first.
- **Orders without an account** are listed at the bottom with a suggested account where the name or phone matches. Nothing is linked automatically.
- **Unchanged:** orders, payments, gate passes, courier holds and dashboards. The page only reads; it never writes to the Tracker.

## Files
- New: `Customers.js`, `customers.html`
- Changed: `Code.js` (page and API wiring), `auth.html` (Customers link), `accounts_beta.html`, `dashboard_beta.html` (link), `loading.html` (this page's step on the loading screen)

## Before going live
- HK has checked the customer matches and Accounts has confirmed the older dues.
- `clasp push` replaces the whole live project: merge the latest `main` first, including any other work that has gone live.

## Steps
1. `git pull`, then `clasp push`.
2. Run `setupCustomerAccounts` once from the Apps Script editor. It creates three empty tabs: Customer Accounts, Customer Order Links and Older Dues.
3. Fill the three tabs from the checked customer list.
4. `clasp deploy -i <deployment ID> -d "Customer accounts (view only)"`.
5. Check that the page's total due, plus the dues on orders without an account, equals the tracker's unpaid total (cancelled and Flipkart orders left out) plus the older dues.

## Known limits
- New orders logged after step 3 appear under "Orders without an account" until they are added to Customer Order Links.
- Lump payments still can't be entered here. That is the next step.
