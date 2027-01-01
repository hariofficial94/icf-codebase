# Go-live: one look for every page (Jan 2027)

The classic CRE, Accounts, Operations and Owner Dashboard pages are removed. Their new layouts are now the only versions.

## What staff see
- Every old address still works and opens the new page: the plain address, `?page=accounts`, `verify`, `delivery`, `ops` and `dashboard`. So do the `-beta` addresses, the menu links and the links in emails.
- The "BETA" label and the "Switch to classic" menu item are gone.
- The Owner Dashboard has a **Rentals** section, with the same figures the classic dashboard had.
- Admin, Settings, Gate and Rentals are unchanged.

## Before going live
1. Tell the staff who still open a classic page, and the directors.
2. Merge the latest main, so nothing live is dropped.

## Deploy
1. `clasp push`, then a new version of the existing deployment.
2. Ask everyone to reload their page. A classic page left open from before may show errors until it is reloaded.
3. Open each address above once and check that the new page comes up.

## Rollback
Choose the previous version under Manage deployments. No sheet columns or data change.
