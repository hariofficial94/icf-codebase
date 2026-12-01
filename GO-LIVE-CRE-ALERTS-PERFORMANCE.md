# Go-live: CRE payment-at-dispatch pop-up + My performance tab (1 Dec 2026)

## What changes
**1. Payment needed for dispatch: pop-up and pinned band** (CRE beta page)
- When Ops taps *Ready – ask CRE to collect payment*, the CRE now gets a **pop-up** on the CRE page within a minute. It plays a short chime and the tab title shows "(N) Payment needed". It shows each order's balance due, a tap-to-call number, how long the goods have waited, and the two actions:
  *Customer has paid – tell Accounts* and *Proceed without payment – ask admin*.
- **Remind me in 30 min** (or Esc, or clicking outside) closes it. The orders then stay in a **red band pinned to the top of every view**, which can't be collapsed. The pop-up comes back after 30 minutes for as long as the CRE hasn't acted.
- Once the CRE has acted, the pop-ups stop. The band row turns **amber** and says "Waiting for Accounts to verify" or "Waiting for the admin's decision".
- If the admin **declines**, the pop-up comes straight back, saying who declined.
- A CRE covering for a colleague sees that colleague's orders too, marked "Covering for …".
- The workflow itself is unchanged. The email, reminders and escalation all work as before.

**2. My performance** (new tab in the left rail, the chart icon)
- **Period:** this week, this month, last month, last 30 days, last 90 days, this quarter, this financial year, or custom dates.
- **Compare with:** the days just before, or the same dates last week, last month or 90 days earlier. Each preset picks a sensible one (this week → last week, this month → last month), and the CRE can change it. Every figure that belongs to the period shows its % change and the earlier figure. Lower-is-better measures (time taken, cancellations, returns) turn red when they go up. "Right now" figures (outstanding balance, overdue follow-ups, delivery updates due) have no comparison.
- **Charts:**
  - order value logged vs money collected, as a running-total line (the default), a daily line or daily bars, with a hover readout
  - top products as bars
  - states as a pie plus bars (top six named, the rest grouped as "Other")
- **Sales:** orders, value, average order, order types. **Collections:** money Accounts verified, payments, orders fully paid off. **Fulfilment:** dispatched, delivered, days to mark delivery, cancellations, returns. **Responsiveness:** how fast the CRE acts on Ops' "collect payment" asks, and how long goods waited for payment.
- No ranking against other CREs, because each CRE sells different products.
- An Admin opening the CRE page gets a CRE picker.

## Files
- New: `CreDash.js`, `cre_alerts.html`, `cre_perf.html`
- Changed: `Code.js` (API wiring), `cre_beta.html` (rail button, view, two includes, a refresh hook)

## Steps
1. `git pull`, then `clasp push`. No new sheet columns or tabs, and no settings.
2. Open the existing web app deployment and update it to the new version. The URL stays the same.
3. Test with a "Test Customer …" end-customer order that has a balance:
   1. As Ops, pick it up and tap *Ready – ask CRE to collect payment*.
   2. As the CRE, the pop-up should appear within a minute.
   3. Dismiss it and check the band is there. Tap *Customer has paid* and check the band turns amber.
4. Open **My performance** and compare a known month against the Accounts verified-payments pop-up.

## Notes
- The 30-minute timer is remembered per browser. A page reload doesn't reset it, but a different computer starts fresh.
- Browsers can mute the chime until the CRE has clicked something on the page. The pop-up still appears.
- Collections come from the Activity Log, so a payment shows up only if Accounts recorded it in the tracker. Flipkart orders aren't counted as collections, because they settle monthly.
