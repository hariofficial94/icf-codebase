# Go-live: the sales head commits the monthly targets (29 Dec 2026)

## What changes
- **My team tab (beta CRE page):** the sales head sets the month's targets: products down the side, people across, a number of pieces or an order value for each. An overall order value and collection per person can be added. This month and the next two can be set; past months are locked. *Add all products* (1 Jan 2027) lists every active product at once; remove one with its cross. Products without a number are left out.
- **PDF to the director:** every commit is emailed as a PDF to each active Director with an email in the Staff tab, with a copy to the sales head if they have an email there. A revision shows the earlier totals next to the new ones. If the email can't be sent, the commitment is still saved, the page says so, and there is an *Email the PDF again* button.
- **CREs:** each person sees their own target and progress at the top of the CRE page, in the classic and the beta layout, and in My performance.
- **Admin page:** the target form is gone. The card only sets who reports to whom.
- **Comparison:** also shows pieces sold.

- **Committed numbers only go up (1 Jan 2027):** from the first commit until the month is over, no person's number and no team total can be reduced or removed. Adding products and raising numbers is allowed. The form asks for a second click before committing. To correct a real mistake, an admin edits the latest version's rows in the *Sales Commitments* tab.
- **The commitment pane folds away:** it is closed when the page opens and opens for setting or increasing targets.

## Files
- New: `SalesCommit.js`, `sales_target_strip.html`
- Changed: `SalesTeam.js`, `SalesProducts.js`, `CreDash.js`, `sales_team.html`, `sales_team_admin.html`, `cre_perf.html`, `cre_beta.html`, `index.html`, `loading.html`

## Steps
1. Check the Email column in the Staff tab for each director who should get the PDF.
2. `clasp push`, then update the existing web app deployment to the new version.
3. The sales head opens `?page=cre-beta`, *My team*, *Set the targets*, then *Commit and email the PDF*.

## Notes
- Every commit adds rows to the *Sales Commitments* tab (created on the first commit) as a new version. The latest version is the target; earlier ones stay.
- A number means pieces, not orders. Orders count from the day they are logged; cancelled orders are left out.
- Selling other products counts towards the overall order value, not towards a product's number.
- The two tabs planned earlier, *Sales Targets* and *Sales Product Targets*, are no longer used.
- To roll back, choose the previous version under Manage deployments. The new tab can stay.

## Targets by category (1 Jan 2027)

- Before the push, check whether the live sheet has a `Sales Commitments` tab. Rows of the older kind (`Product`) still work: each is read as a category of one product. But a number committed that way can't be reduced or regrouped until its month is over.
- `Sales Categories` is created the first time the sales head saves the categories. No setup is needed.
- After the deploy: the sales head opens My team, makes the categories, then sets the targets.

## Minimum and target (1 Jan 2027)

- No setup. `Sales Commitments` gets a `Minimum` column at the end; rows without one still work and show no minimum.
- A minimum can be added to a month that is already committed. After that it can't be reduced until the month is over.
