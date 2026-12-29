# Go-live: sales head, team and targets (29 Dec 2026)

## What changes
- **Admin page:** new card *Sales team and targets*. Choose who each CRE reports to (change it any time), and set the team's monthly target for order value and collection. This month and the next two can be set; past months can't be changed.
- **CRE page (beta layout):** the sales head gets a **My team** tab. It shows the team and each person against target, sales today / this week / this month, money still to collect, what needs attention, and open orders. The head splits the team target; what isn't given out stays with the head.
- **View only:** the head can open the team's orders but not change them. Approvals are unchanged.
- **My performance:** anyone with a target sees this month's progress at the top. The head can also pick a team member there.
- CREs who aren't in a team see no change.

## Files
- New: `SalesTeam.js`, `sales_team.html`, `sales_team_admin.html`
- Changed: `Code.js`, `CreDash.js`, `admin.html`, `cre_beta.html`, `cre_perf.html`

## Steps
1. `clasp push`, then update the existing web app deployment to the new version. The URL stays the same.
2. Admin page: set Amrutha and Mini to report to Greeshma, then save the team target. The *Sales Team* and *Sales Targets* tabs are created on the first save.
3. Greeshma opens the CRE page (`?page=cre-beta`), then *My team*, then *Split the target*.

## Notes
- The classic CRE page has no My team tab.
- Order value and collection follow the My performance rules: cancelled orders are left out of order value, and Flipkart settlements aren't counted as collection.
- To roll back, choose the previous version under Manage deployments. The two new tabs can stay.
