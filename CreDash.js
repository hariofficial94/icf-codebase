/**
 * CRE page additions (1 Dec 2026, Hari)
 * =====================================
 * 1. PAYMENT-AT-DISPATCH ALERT -- getCrePayAlerts
 *    Ops' "Ready - ask CRE to collect payment" used to reach the CRE only by
 *    email and a row in the collapsible "Needs your action" list, so it was
 *    easy to miss. The CRE page (cre_alerts.html) now shows a pop-up for
 *    every order of theirs waiting on them, which they can dismiss; it then
 *    sits as a band pinned to the top of every view and pops up again after
 *    30 minutes. Once the CRE has acted (told Accounts the customer paid, or
 *    asked the admin to proceed without payment) the pop-ups stop and the
 *    band turns amber ("waiting on Accounts / the admin"). If the admin
 *    declines, the alert key changes and the pop-up starts again at once.
 *    Read-only: the actions are the existing creCustomerSaysPaid /
 *    creProceedWithoutPayment (Ops.js), so the workflow itself is unchanged.
 *
 * 2. MY PERFORMANCE -- getCrePerformance({ from, to, compare, staffCode })
 *    A CRE's own figures for a date range (cre_perf.html, its own tab):
 *      Sales           orders logged + value (by Date Logged), average order,
 *                      order types, top products, states
 *      Collections     money Accounts verified on the CRE's orders (advance
 *                      verifications + balance payments, from the Activity
 *                      Log -- same source as Accounts' verified-payments
 *                      pop-up), orders fully paid off
 *      Fulfilment      dispatched, delivered, days from dispatch to the
 *                      delivery being marked, cancellations, returns
 *      Responsiveness  working-day hours from Ops' "ask CRE to collect payment"
 *                      to the CRE's first move (or the payment), and days the
 *                      goods waited for money
 *    Every one of those is worked out twice: for the period, and for the
 *    window it's compared with (compare = 'week' / 'month' / 'd90': the same
 *    dates a week / a calendar month / 90 days earlier; otherwise the same
 *    number of days just before). "Right now" figures (outstanding balance,
 *    overdue follow-ups, delivery updates due) aren't tied to a period, so
 *    they carry no comparison.
 *    No ranking against other CREs (removed 1 Dec 2026): each CRE sells
 *    different products, so the yardstick is their own earlier figures.
 *    CREs always see themselves; an Admin can pick a CRE.
 *    Flipkart orders count in sales but not in collections (they settle
 *    monthly through Accounts, not per order).
 */

var CRE_PAY_ALERT_REPOP_MIN = 30; // shown to the page; the page does the timing

// ================================================================
// 1. Payment needed for dispatch -- the CRE's alert list
// ================================================================
function getCrePayAlerts_() {
  var data = opsReadOrders_();
  var staffMap = getStaffMap_(false);
  var scope = creScope_(); // null for an Admin: every order
  var pxByOrder = {};
  readPaymentExceptions_().forEach(function (r) {
    if (r.type !== PX_DISPATCH) return;
    pxByOrder[r.trackerId.toLowerCase()] = r; // rows are in time order, so the last one wins
  });
  var tz = Session.getScriptTimeZone();
  var now = Date.now();
  var out = [];
  data.rows.forEach(function (o) {
    if (String(o.get('Status') || '') !== STATUS_READY_PAY) return;
    var id = String(o.get('Tracker ID'));
    var owner = resolveOwnerCode_(o.get('CRE Code'), o.get('CRE Name'), staffMap);
    if (scope && !scope.ownsOrCovers(owner)) return;
    var fromMs = opsMs_(o.get('Payment Hold From')) || 0;
    var px = pxByOrder[id.toLowerCase()] || null;
    // Only a request made during THIS wait counts (an old declined one from before doesn't).
    if (px && fromMs && (px.requestedAtMs || 0) < fromMs && px.status !== 'Pending') px = null;
    var saysPaid = String(o.get('Customer Says Paid') || '');
    var state = 'act', waitingOn = '';
    if (px && px.status === 'Pending') { state = 'waiting'; waitingOn = 'admin'; }
    else if (saysPaid) { state = 'waiting'; waitingOn = 'Accounts'; }
    var declined = px && px.status === 'Declined' ? px : null;
    var hours = fromMs ? opsWorkingHours_(fromMs, now) : 0;
    var ownerStaff = staffMap[owner];
    out.push({
      trackerId: id,
      institution: String(o.get('Institution / Customer') || ''),
      phone: String(o.get('Customer Phone Number') || ''),
      balanceDue: computeBalanceDue(o.get('Total Order Value'), o.get('Advance Received')),
      total: Number(o.get('Total Order Value')) || 0,
      priority: String(o.get('Priority Level') || 'Normal'),
      readySinceMs: fromMs,
      readySince: fromMs ? Utilities.formatDate(new Date(fromMs), tz, 'dd-MMM, hh:mm a') : '',
      workingDays: Math.floor(hours / 24 * 10) / 10,
      state: state,
      waitingOn: waitingOn,
      customerSaysPaid: saysPaid,
      requestId: px ? px.requestId : '',
      declinedBy: declined ? String(declined.decidedBy || '').replace(/ \(.*$/, '') : '',
      // Changes whenever the CRE must act afresh (a new wait, or a fresh decline): the page treats
      // a new key as not yet dismissed, so a decline brings the pop-up straight back.
      alertKey: id + '|' + fromMs + (declined ? '|D' + declined.requestId : ''),
      coverNote: scope && owner !== scope.me.code ? 'Covering for ' + (ownerStaff ? ownerStaff.name : owner) : ''
    });
  });
  out.sort(function (a, b) {
    return (a.state === 'act' ? 0 : 1) - (b.state === 'act' ? 0 : 1) || (a.readySinceMs - b.readySinceMs);
  });
  return { items: out, repopMinutes: CRE_PAY_ALERT_REPOP_MIN };
}

// ================================================================
// 2. My performance
// ================================================================
function getCrePerformance_(form) {
  form = form || {};
  var me = CURRENT_STAFF_;
  var tz = Session.getScriptTimeZone();
  var staffMap = getStaffMap_(false);
  var creList = Object.keys(staffMap).map(function (k) { return staffMap[k]; })
    .filter(function (s) { return s.active && s.role === 'CRE'; })
    .sort(function (a, b) { return a.name < b.name ? -1 : 1; });

  // A sales head (SalesTeam.js) may pick someone who reports to them; any other CRE sees only themselves.
  var team = me.role === 'CRE' && typeof stTeamOf_ === 'function' ? stTeamOf_(me.code, staffMap) : [];
  var who;
  if (me.role === 'CRE') {
    who = String(form.staffCode || '').toUpperCase();
    if (team.indexOf(who) === -1) who = me.code;
    creList = team.length ? [{ code: me.code, name: me.name }].concat(team.map(function (c) { return staffMap[c]; })) : [];
  }
  else who = String(form.staffCode || '').toUpperCase() || (creList[0] ? creList[0].code : '');
  if (!who) throw new Error('No active CRE to show.');
  var whoStaff = staffMap[who] || { code: who, name: who };

  // ---- the period, and the window it's compared with ----
  var ymdRe = /^\d{4}-\d{2}-\d{2}$/;
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var from = ymdRe.test(form.from || '') ? form.from : today.slice(0, 8) + '01';
  var to = ymdRe.test(form.to || '') ? form.to : today;
  if (to < from) { var t = from; from = to; to = t; }
  var cur = { a: cdDayStartMs_(from, tz), b: cdDayStartMs_(to, tz) + 86400000 }; // [a, b)
  var spanDays = Math.round((cur.b - cur.a) / 86400000);
  // compare: 'week' = the same dates a week earlier, 'month' = the same dates a calendar month
  // earlier, 'd90' = 90 days earlier, anything else = the same number of days just before.
  var compare = ['week', 'month', 'd90'].indexOf(form.compare) !== -1 ? form.compare : 'prior';
  var prev;
  if (compare === 'week') prev = { a: cur.a - 7 * 86400000, b: cur.b - 7 * 86400000 };
  else if (compare === 'd90') prev = { a: cur.a - 90 * 86400000, b: cur.b - 90 * 86400000 };
  else if (compare === 'month') prev = { a: cdDayStartMs_(cdShiftMonth_(from), tz), b: cdDayStartMs_(cdShiftMonth_(to), tz) + 86400000 };
  else prev = { a: cur.a - spanDays * 86400000, b: cur.a };
  // This month's own target, if there is one -- always the current month, whatever period is picked.
  var month = { a: cdDayStartMs_(today.slice(0, 8) + '01', tz), b: cdDayStartMs_(today, tz) + 86400000 };
  var target = null;
  try { if (typeof stPersonalTarget_ === 'function') target = stPersonalTarget_(who, today.slice(0, 7), staffMap); }
  catch (e) { Logger.log('perf target failed: ' + e); }
  function inW(w, ms) { return !!ms && ms >= w.a && ms < w.b; }

  // ---- read everything once ----
  var data = opsReadOrders_();
  var ownerOf = {}, mine = [];
  data.rows.forEach(function (o) {
    var id = String(o.get('Tracker ID'));
    var owner = resolveOwnerCode_(o.get('CRE Code'), o.get('CRE Name'), staffMap);
    ownerOf[id.toLowerCase()] = owner;
    if (owner === who) mine.push(o);
  });
  var lineItems = {};
  try {
    getAllLineItems_().forEach(function (it) {
      var k = String(it.trackerId).toLowerCase();
      (lineItems[k] = lineItems[k] || []).push(it);
    });
  } catch (e) { Logger.log('perf line items failed: ' + e); }
  var cancels = cdRead_(typeof readCancellations_ === 'function' ? readCancellations_ : null, who);
  var returns = cdRead_(typeof readReturns_ === 'function' ? readReturns_ : null, who);

  // Activity Log -> this CRE's verified payments, and each "ask CRE to collect payment" with
  // the time of the CRE's first move (or the payment) -- or null while it's still open.
  var payments = [], asks = [], openAsk = {};
  var earliest = Math.min(cur.a, prev.a, target ? month.a : cur.a);
  var log = SpreadsheetApp.openById(SHEET_ID).getSheetByName(ACTIVITY_LOG_SHEET_NAME);
  if (log && log.getLastRow() >= 2) {
    var rows = log.getRange(2, 1, log.getLastRow() - 1, 7).getValues();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!(r[0] instanceof Date)) continue;
      var ms = r[0].getTime();
      if (ms < earliest) continue;
      var tid = String(r[5] || '').toLowerCase();
      if (ownerOf[tid] !== who) continue;
      var action = String(r[4] || ''), detail = String(r[6] || '');
      var amt = cdPaymentAmount_(action, detail);
      if (amt) payments.push({ ms: ms, amt: amt });
      if (action.indexOf('asked CRE to collect payment') !== -1) {
        openAsk[tid] = { ms: ms, answeredMs: null }; asks.push(openAsk[tid]); continue;
      }
      if (openAsk[tid] && (action === 'Customer says paid' || action.indexOf('dispatch without full payment') !== -1 ||
          action === 'Recorded balance payment' || action === 'Decided payment exception')) {
        openAsk[tid].answeredMs = ms; delete openAsk[tid];
      }
    }
  }
  var nowMs = Date.now();

  // ---- everything that is counted per window ----
  function stats(w) {
    var s = { orders: 0, value: 0, cancelledOrders: 0, types: {}, products: {}, states: {},
              collected: 0, payments: 0, cleared: 0,
              dispatched: 0, delivered: 0, delDays: 0, delN: 0, holdDays: 0, holdN: 0 };
    mine.forEach(function (o) {
      var key = String(o.get('Tracker ID')).toLowerCase();
      var status = String(o.get('Status') || '');
      var cancelled = isCancelledStatus_(status);
      var total = Number(o.get('Total Order Value')) || 0;
      if (inW(w, cdMs_(o.get('Date Logged')))) {
        if (cancelled) s.cancelledOrders++;
        else {
          var otype = normalizeOrderType_(o.get('Order Type'));
          s.orders++; s.value += total;
          s.types[otype] = (s.types[otype] || 0) + 1;
          (lineItems[key] || []).forEach(function (it) {
            var p = s.products[it.product] = s.products[it.product] || { qty: 0, orders: 0 };
            p.qty += it.quantity; p.orders++;
          });
          var st = String(o.get('State') || '').trim() || 'Not recorded';
          var sv = s.states[st] = s.states[st] || { orders: 0, value: 0 };
          sv.orders++; sv.value += total;
        }
      }
      if (cancelled) return;
      if (inW(w, cdMs_(o.get('Balance Fully Paid Timestamp')))) s.cleared++;
      if (!isDispatchedStatus_(status)) return;
      var dispMs = cdMs_(o.get('Gate Out Timestamp')) || cdMs_(o.get('Dispatch Timestamp'));
      if (inW(w, dispMs)) {
        s.dispatched++;
        var hold = Number(o.get('Payment Hold Hours')) || 0;
        if (hold > 0) { s.holdDays += hold / 24; s.holdN++; }
      }
      var delMs = cdMs_(o.get('Delivered Timestamp'));
      if (String(o.get('Delivery Status') || '') === 'Delivered' && inW(w, delMs)) {
        s.delivered++;
        if (dispMs && delMs >= dispMs) { s.delDays += (delMs - dispMs) / 86400000; s.delN++; }
      }
    });
    payments.forEach(function (p) { if (inW(w, p.ms)) { s.collected += p.amt; s.payments++; } });
    // Asks made in the window; one still open counts up to now, so ignoring it doesn't flatter the average.
    var reacts = asks.filter(function (x) { return inW(w, x.ms); })
      .map(function (x) { return opsWorkingHours_(x.ms, x.answeredMs || nowMs); });
    return {
      orders: s.orders, value: s.value, avgOrder: s.orders ? s.value / s.orders : null, cancelledOrders: s.cancelledOrders,
      types: s.types, products: s.products, states: s.states,
      collected: s.collected, payments: s.payments, cleared: s.cleared,
      dispatched: s.dispatched, delivered: s.delivered, avgDaysToDelivered: s.delN ? s.delDays / s.delN : null,
      cancellations: cancels.filter(function (c) { return c.status === 'Approved' && inW(w, c.decidedAtMs); }).length,
      returns: returns.filter(function (x) { return inW(w, x.requestedAtMs) && ['Declined', 'Withdrawn', 'Cancelled'].indexOf(x.status) === -1; }).length,
      payAsks: reacts.length,
      reactAvgHours: reacts.length ? reacts.reduce(function (a, b) { return a + b; }, 0) / reacts.length : null,
      reactWithinDay: reacts.filter(function (h) { return h <= 24; }).length, // opsWorkingHours_ counts 24 h per working day
      avgDaysWaitingForPay: s.holdN ? s.holdDays / s.holdN : null, payHoldOrders: s.holdN
    };
  }
  var C = stats(cur), P = stats(prev);
  if (target) {
    var T = stats(month);
    target.month = today.slice(0, 7); target.doneValue = T.value; target.doneCollect = T.collected;
  }

  var productTargets = [];
  try { if (typeof spPersonalProducts_ === 'function') productTargets = spPersonalProducts_(who, today.slice(0, 7), staffMap, data.rows, month.a, month.b); }
  catch (e) { Logger.log('perf product targets failed: ' + e); }

  // ---- "right now" -- not tied to a period, so no comparison ----
  var snap = { outstanding: 0, outstandingOrders: 0, dispatchedUnpaid: 0, dispatchedUnpaidOrders: 0,
               followUpsOverdue: 0, waitingForPayNow: 0, oldestWaitDays: 0, awaitingUpdate: 0, overdueUpdate: 0 };
  mine.forEach(function (o) {
    var status = String(o.get('Status') || '');
    if (isCancelledStatus_(status)) return;
    var dispatched = isDispatchedStatus_(status), dstat = String(o.get('Delivery Status') || '');
    var flip = normalizeOrderType_(o.get('Order Type')) === 'Flipkart';
    var balance = flip ? 0 : computeBalanceDue(o.get('Total Order Value'), o.get('Advance Received'));
    if (dispatched && dstat !== 'Delivered' && dstat !== 'Returned') {
      snap.awaitingUpdate++;
      var dms = cdMs_(o.get('Gate Out Timestamp')) || cdMs_(o.get('Dispatch Timestamp'));
      if (dms && nowMs - dms > 3 * 86400000) snap.overdueUpdate++;
    }
    if (balance > 0) {
      snap.outstanding += balance; snap.outstandingOrders++;
      if (dispatched) { snap.dispatchedUnpaid += balance; snap.dispatchedUnpaidOrders++; }
      var fu = cdMs_(o.get('Payment Follow-up Date'));
      if (fu && Utilities.formatDate(new Date(fu), tz, 'yyyy-MM-dd') < today) snap.followUpsOverdue++;
    }
    if (status === STATUS_READY_PAY) {
      snap.waitingForPayNow++;
      var hf = opsMs_(o.get('Payment Hold From'));
      if (hf) snap.oldestWaitDays = Math.max(snap.oldestWaitDays, Math.floor(opsWorkingHours_(hf, nowMs) / 24 * 10) / 10);
    }
  });

  // ---- day-by-day (or 7-day blocks for long ranges) for the chart ----
  var byWeek = spanDays > 45, stepMs = (byWeek ? 7 : 1) * 86400000;
  var series = [];
  for (var d = cur.a; d < cur.b; d += stepMs) series.push({
    ymd: Utilities.formatDate(new Date(d), tz, 'yyyy-MM-dd'),
    label: Utilities.formatDate(new Date(d), tz, byWeek ? "'Wk of' dd MMM" : 'dd MMM'), logged: 0, collected: 0 });
  function slot(ms) { var k = Math.floor((ms - cur.a) / stepMs); return series[k] || null; }
  mine.forEach(function (o) {
    var ms = cdMs_(o.get('Date Logged'));
    if (!inW(cur, ms) || isCancelledStatus_(String(o.get('Status') || ''))) return;
    var sl = slot(ms); if (sl) sl.logged += Number(o.get('Total Order Value')) || 0;
  });
  payments.forEach(function (p) { if (inW(cur, p.ms)) { var sl = slot(p.ms); if (sl) sl.collected += p.amt; } });

  // Top products / states, each with its figure in the comparison window.
  var products = Object.keys(C.products).map(function (k) {
    var pp = P.products[k] || { qty: 0, orders: 0 };
    return { name: k, qty: C.products[k].qty, orders: C.products[k].orders, prevQty: pp.qty };
  }).sort(function (a, b) { return b.qty - a.qty || b.orders - a.orders; }).slice(0, 8);
  var states = Object.keys(C.states).map(function (k) {
    var ps = P.states[k] || { orders: 0, value: 0 };
    return { name: k, value: C.states[k].value, orders: C.states[k].orders, prevValue: ps.value };
  }).sort(function (a, b) { return b.value - a.value; });
  function strip(x) { delete x.products; delete x.states; return x; }

  function fmtD(ms) { return Utilities.formatDate(new Date(ms), tz, 'yyyy-MM-dd'); }
  return {
    cre: { code: whoStaff.code, name: whoStaff.name },
    canPick: me.role !== 'CRE' || team.length > 0,
    cres: creList.map(function (s) { return { code: s.code, name: s.name }; }),
    target: target, productTargets: productTargets, targetMonth: today.slice(0, 7),
    from: from, to: to, days: spanDays,
    compare: compare, prevFrom: fmtD(prev.a), prevTo: fmtD(prev.b - 86400000),
    asOf: Utilities.formatDate(new Date(), tz, 'dd-MMM, hh:mm a'),
    series: series, seriesByWeek: byWeek,
    cur: strip(C), prev: strip(P),
    products: products, states: states,
    now: snap
  };
}

/** 'yyyy-MM-dd' one calendar month earlier; 31 Mar -> 28/29 Feb, and any month's last day ->
 *  the previous month's last day (so 1-30 Nov compares with all of October, 1-31 Oct). */
function cdShiftMonth_(ymd) {
  var p = ymd.split('-').map(Number), y = p[0], m = p[1] - 1, d = p[2];
  var monthEnd = d === new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
  if (m === 0) { y--; m = 12; }
  var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (monthEnd) d = last;
  return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + Math.min(d, last)).slice(-2);
}

/** Rupees in one Activity Log line that records verified money, 0 for any other line. */
function cdPaymentAmount_(action, detail) {
  if (action !== 'Verified payment' && action !== 'Recorded balance payment') return 0;
  var m = detail.match(/Rs\.\s*([\d,]+(?:\.\d+)?)/);
  return m && !/No advance/.test(detail) ? Number(m[1].replace(/,/g, '')) || 0 : 0;
}

function cdRead_(reader, who) {
  if (!reader) return [];
  try { return reader().filter(function (x) { return x.ownerCode === who; }); }
  catch (e) { Logger.log('perf read failed: ' + e); return []; }
}

function cdMs_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return v.getTime();
  return 0;
}

function cdDayStartMs_(ymd, tz) {
  return Utilities.parseDate(ymd + ' 00:00:00', tz, 'yyyy-MM-dd HH:mm:ss').getTime();
}

// ================================================================
// Wiring
// ================================================================
function creDashApiMap_() {
  return {
    getCrePayAlerts:   { fn: getCrePayAlerts_,   roles: ['CRE'] },
    getCrePerformance: { fn: getCrePerformance_, roles: ['CRE'] }
  };
}
