# Go-live: maintenance mode (29 Dec 2026)

## What changes
- **Admin page:** new card *Maintenance*. Choose the warning time (5 minutes by default) and, if needed, test logins that may get in. Then *Start maintenance*.
- **Every page:** staff see a countdown, then an "Under maintenance" screen. When it ends they are asked to reload.
- **Server:** while it is on, every action is refused, also from pages opened earlier. Only the Admin who started it and the ticked test logins get in. Other Admins are locked out.
- **10-minute alert check:** skipped while it is on; the next run catches up.
- **After it ends:** a page opened before the end can't save until it is reloaded.
- **Sheet:** ICF Admin menu > *End maintenance*, in case the Admin page doesn't open.
- No new tabs, columns or settings.

## Files
- New: `Maintenance.js`, `maintenance.html`, `maintenance_admin.html`
- Changed: `Code.js`, `auth.html`, `admin.html`

## Putting this version live (once, outside office hours)
This deploy adds the button, so it can't be protected by it.
1. Check that nobody is working. Ask staff to close their pages.
2. Pull the latest `main`, merge it into this branch and retest. `clasp push` replaces all uploaded code, so anything missing here (such as the sales head view) would disappear from the live system.
3. `clasp push`, then `clasp deploy -i <deployment ID> -d "Maintenance mode"`.
4. Open the Admin page. Start maintenance with *None – start now*.
5. In another browser, open a staff page: it shows "Under maintenance".
6. In the spreadsheet, check that ICF Admin > *End maintenance* is there and ends it. The staff page asks for a reload.
7. Next morning, staff must reload once. Pages left open from before this version don't have the maintenance screen (the server still refuses them during maintenance).

## Every deploy after that
1. Admin page > *Start maintenance*.
2. Wait for the green **Safe to deploy**. Don't run `clasp push` before it: the alert check and the sheet menu may use uploaded code straight away.
3. `clasp push`, then `clasp deploy -i <deployment ID> -d "..."`.
4. Test in a new tab, with the starter's login or a test login. *Test CRE* is set to Active = N in the Staff tab; it must be Y to be used.
5. *End maintenance*.

## If something goes wrong
- **The new version is faulty:** leave maintenance on, put the previous version back (`clasp deploy -i <deployment ID> -V <version>`), then end maintenance.
- **Going back to a version from before this feature (110 or older)** lets everyone in, because that code doesn't know about maintenance.

## What it doesn't stop
- Someone typing directly in the spreadsheet, or using the other ICF Admin menu items.
