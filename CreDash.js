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
 * 2. MY PERFORMANCE -- getCrePerformance({ from, to, staffCode })
 *    A CRE's own figures for a date range (cre_perf.html, its own tab):
 *      Sales           orders logged + value (by Date Logged), average order,
 *                      order types, top products, top states
 *      Collections     money Accounts verified on the CRE's orders (advance
 *                      verifications + balance payments, from the Activity
 *                      Log -- same source as Accounts' verified-payments
 *                      pop-up), balances fully cleared; outstanding now
 *      Fulfilment      dispatched, delivered, days from dispatch to the
 *                      delivery being marked, cancellations, returns
 *      Responsiveness  working-day hours from Ops' "ask CRE to collect payment"
 *                      to the CRE's first move (or the payment), days the
 *                      goods waited for money, overdue follow-ups, and the
 *                      CRE's rank among active CREs (rank only -- other CREs'
 *                      figures are never sent to the page)
 *    Each headline also carries the previous period of the same length, for
 *    the up/down change. CREs always see themselves; an Admin can pick a CRE.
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

  var who;
  if (me.role === 'CRE') who = me.code;
  else who = String(form.staffCode || '').toUpperCase() || (creList[0] ? creList[0].code : '');
  if (!who) throw new Error('No active CRE to show.');
  var whoStaff = staffMap[who] || { code: who, name: who };

  // ---- the period, and the one before it of the same length ----
  var ymdRe = /^\d{4}-\d{2}-\d{2}$/;
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var from = ymdRe.test(form.from || '') ? form.from : today.slice(0, 8) + '01';
  var to = ymdRe.test(form.to || '') ? form.to : today;
  if (to < from) { var t = from; from = to; to = t; }
  var fromMs = cdDayStartMs_(from, tz), toMs = cdDayStartMs_(to, tz) + 86400000; // [fromMs, toMs)
  var spanDays = Math.round((toMs - fromMs) / 86400000);
  var prevFromMs = fromMs - spanDays * 86400000, prevToMs = fromMs;
  function inP(ms) { return ms && ms >= fromMs && ms < toMs; }
  function inPrev(ms) { return ms && ms >= prevFromMs && ms < prevToMs; }

  // ---- orders ----
  var data = opsReadOrders_();
  var ownerOf = {};          // trackerIdLower -> owner code (every order, for the log and ranks)
  var mine = [];             // this CRE's order rows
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

  var sales = { orders: 0, value: 0, cancelledOrders: 0, prevOrders: 0, prevValue: 0, types: {}, products: {}, states: {} };
  var bucketByWeek = spanDays > 45;
  var series = {}; // bucket label key -> { logged, collected }
  function bucketKey(ms) {
    // Days, or (for a long range) 7-day blocks counted from the first day of the range.
    var start = bucketByWeek ? fromMs + Math.floor((ms - fromMs) / (7 * 86400000)) * 7 * 86400000 : ms;
    return Utilities.formatDate(new Date(start), tz, 'yyyy-MM-dd');
  }
  function addSeries(ms, key, amt) {
    var b = bucketKey(ms);
    series[b] = series[b] || { logged: 0, collected: 0 };
    series[b][key] += amt;
  }

  var ful = { dispatched: 0, prevDispatched: 0, delivered: 0, deliverDaysSum: 0, deliverDaysN: 0, awaitingUpdate: 0, overdueUpdate: 0 };
  var snap = { outstanding: 0, outstandingOrders: 0, dispatchedUnpaid: 0, dispatchedUnpaidOrders: 0, followUpsOverdue: 0, waitingForPayNow: 0, oldestWaitDays: 0 };
  var col = { cleared: 0 };
  var resp = { holdDaysSum: 0, holdN: 0 };
  var nowMs = Date.now();

  mine.forEach(function (o) {
    var id = String(o.get('Tracker ID')), key = id.toLowerCase();
    var status = String(o.get('Status') || ''), dstat = String(o.get('Delivery Status') || '');
    var cancelled = isCancelledStatus_(status);
    var total = Number(o.get('Total Order Value')) || 0;
    var loggedMs = cdMs_(o.get('Date Logged'));
    var otype = normalizeOrderType_(o.get('Order Type'));
    var flip = otype === 'Flipkart';

    // Sales (by the day the order was logged)
    if (inP(loggedMs)) {
      if (cancelled) sales.cancelledOrders++;
      else {
        sales.orders++; sales.value += total;
        sales.types[otype] = (sales.types[otype] || 0) + 1;
        (lineItems[key] || []).forEach(function (it) {
          var p = sales.products[it.product] = sales.products[it.product] || { qty: 0, orders: 0 };
          p.qty += it.quantity; p.orders++;
        });
        var st = String(o.get('State') || '').trim() || 'Not recorded';
        var s = sales.states[st] = sales.states[st] || { orders: 0, value: 0 };
        s.orders++; s.value += total;
        addSeries(loggedMs, 'logged', total);
      }
    } else if (inPrev(loggedMs) && !cancelled) { sales.prevOrders++; sales.prevValue += total; }

    if (cancelled) return;
    var balance = flip ? 0 : computeBalanceDue(o.get('Total Order Value'), o.get('Advance Received'));
    var dispatched = isDispatchedStatus_(status);

    // Collections: balances cleared in the period
    if (inP(cdMs_(o.get('Balance Fully Paid Timestamp')))) col.cleared++;

    // Fulfilment (by the day it happened)
    var dispMs = cdMs_(o.get('Gate Out Timestamp')) || cdMs_(o.get('Dispatch Timestamp'));
    if (dispatched && inP(dispMs)) {
      ful.dispatched++;
      var hold = Number(o.get('Payment Hold Hours')) || 0;
      if (hold > 0) { resp.holdDaysSum += hold / 24; resp.holdN++; }
    } else if (dispatched && inPrev(dispMs)) ful.prevDispatched++;
    var delMs = cdMs_(o.get('Delivered Timestamp'));
    if (dispatched && dstat === 'Delivered' && inP(delMs)) {
      ful.delivered++;
      if (dispMs && delMs >= dispMs) { ful.deliverDaysSum += (delMs - dispMs) / 86400000; ful.deliverDaysN++; }
    }

    // Snapshot -- as things stand now, whatever the period
    if (dispatched && dstat !== 'Delivered' && dstat !== 'Returned') {
      ful.awaitingUpdate++;
      if (dispMs && nowMs - dispMs > 3 * 86400000) ful.overdueUpdate++;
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

  // ---- Activity Log: collections + reaction to "ask CRE to collect payment" ----
  var collectedBy = {};      // owner code -> amount in the period (for the rank)
  var collected = 0, payments = 0, prevCollected = 0;
  var holdStarts = {};       // trackerIdLower -> ms of Ops' latest "ask CRE" not yet answered
  var reactions = [];        // working hours to the first move, for asks made in the period
  var log = SpreadsheetApp.openById(SHEET_ID).getSheetByName(ACTIVITY_LOG_SHEET_NAME);
  if (log && log.getLastRow() >= 2) {
    var rows = log.getRange(2, 1, log.getLastRow() - 1, 7).getValues();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!(r[0] instanceof Date)) continue;
      var ms = r[0].getTime();
      if (ms < prevFromMs) continue; // nothing earlier matters
      var action = String(r[4] || ''), tid = String(r[5] || '').toLowerCase(), detail = String(r[6] || '');
      var owner = ownerOf[tid];
      if (action === 'Verified payment' || action === 'Recorded balance payment') {
        var m = detail.match(/Rs\.\s*([\d,]+(?:\.\d+)?)/);
        var amt = m && !/No advance/.test(detail) ? Number(m[1].replace(/,/g, '')) || 0 : 0;
        if (amt && owner) {
          if (inP(ms)) {
            collectedBy[owner] = (collectedBy[owner] || 0) + amt;
            if (owner === who) { collected += amt; payments++; addSeries(ms, 'collected', amt); }
          } else if (inPrev(ms) && owner === who) prevCollected += amt;
        }
      }
      if (owner !== who) continue;
      if (action.indexOf('asked CRE to collect payment') !== -1) { holdStarts[tid] = ms; continue; }
      if (holdStarts[tid] && (action === 'Customer says paid' || action.indexOf('dispatch without full payment') !== -1 ||
          action === 'Recorded balance payment' || action === 'Decided payment exception')) {
        if (inP(holdStarts[tid])) reactions.push(opsWorkingHours_(holdStarts[tid], ms));
        delete holdStarts[tid];
      }
    }
  }
  // Asks in the period still unanswered count up to now, so ignoring one doesn't flatter the average.
  Object.keys(holdStarts).forEach(function (k) { if (inP(holdStarts[k])) reactions.push(opsWorkingHours_(holdStarts[k], nowMs)); });

  // ---- ranks among active CREs (rank only; nobody else's numbers leave the server) ----
  var valueBy = {}, ordersBy = {};
  data.rows.forEach(function (o) {
    if (isCancelledStatus_(String(o.get('Status') || ''))) return;
    if (!inP(cdMs_(o.get('Date Logged')))) return;
    var owner = ownerOf[String(o.get('Tracker ID')).toLowerCase()];
    valueBy[owner] = (valueBy[owner] || 0) + (Number(o.get('Total Order Value')) || 0);
    ordersBy[owner] = (ordersBy[owner] || 0) + 1;
  });
  function rankOf(map) {
    var codes = creList.map(function (s) { return s.code; });
    if (codes.indexOf(who) === -1) codes.push(who);
    var mineV = map[who] || 0;
    return { rank: 1 + codes.filter(function (c) { return (map[c] || 0) > mineV; }).length, of: codes.length };
  }

  // ---- shape for the page ----
  function topN(obj, n, sortKey) {
    return Object.keys(obj).map(function (k) { var v = obj[k]; v.name = k; return v; })
      .sort(function (a, b) { return b[sortKey] - a[sortKey]; }).slice(0, n);
  }
  var seriesOut = [];
  for (var d = fromMs; d < toMs; d += (bucketByWeek ? 7 : 1) * 86400000) {
    var bk = bucketKey(d);
    var v = series[bk] || { logged: 0, collected: 0 };
    seriesOut.push({ ymd: bk, label: Utilities.formatDate(new Date(d), tz, bucketByWeek ? "'Wk of' dd MMM" : 'dd MMM'), logged: v.logged, collected: v.collected });
  }
  var reactAvg = reactions.length ? reactions.reduce(function (s, x) { return s + x; }, 0) / reactions.length : null;
  var withinDay = reactions.filter(function (h) { return h <= 24; }).length; // within one working day (opsWorkingHours_ counts 24 h per working day)

  return {
    cre: { code: whoStaff.code, name: whoStaff.name },
    canPick: me.role !== 'CRE',
    cres: me.role !== 'CRE' ? creList.map(function (s) { return { code: s.code, name: s.name }; }) : [],
    from: from, to: to, days: spanDays,
    prevFrom: Utilities.formatDate(new Date(prevFromMs), tz, 'yyyy-MM-dd'),
    prevTo: Utilities.formatDate(new Date(prevToMs - 86400000), tz, 'yyyy-MM-dd'),
    asOf: Utilities.formatDate(new Date(), tz, 'dd-MMM, hh:mm a'),
    series: seriesOut, seriesByWeek: bucketByWeek,
    sales: {
      orders: sales.orders, value: sales.value, avgOrder: sales.orders ? sales.value / sales.orders : 0,
      prevOrders: sales.prevOrders, prevValue: sales.prevValue, cancelledOrders: sales.cancelledOrders,
      types: sales.types, topProducts: topN(sales.products, 6, 'qty'), topStates: topN(sales.states, 6, 'value')
    },
    collections: {
      collected: collected, payments: payments, prevCollected: prevCollected, cleared: col.cleared,
      outstanding: snap.outstanding, outstandingOrders: snap.outstandingOrders,
      dispatchedUnpaid: snap.dispatchedUnpaid, dispatchedUnpaidOrders: snap.dispatchedUnpaidOrders,
      followUpsOverdue: snap.followUpsOverdue
    },
    fulfilment: {
      dispatched: ful.dispatched, prevDispatched: ful.prevDispatched, delivered: ful.delivered,
      avgDaysToDelivered: ful.deliverDaysN ? ful.deliverDaysSum / ful.deliverDaysN : null,
      awaitingUpdate: ful.awaitingUpdate, overdueUpdate: ful.overdueUpdate,
      cancellations: cdCount_(typeof readCancellations_ === 'function' ? readCancellations_ : null, who, function (c) {
        return c.status === 'Approved' && inP(c.decidedAtMs); }),
      returns: cdCount_(typeof readReturns_ === 'function' ? readReturns_ : null, who, function (x) {
        return inP(x.requestedAtMs) && x.status !== 'Declined' && x.status !== 'Withdrawn' && x.status !== 'Cancelled'; })
    },
    responsiveness: {
      payAsks: reactions.length, reactAvgHours: reactAvg, reactWithinDay: withinDay,
      avgDaysWaitingForPay: resp.holdN ? resp.holdDaysSum / resp.holdN : null, payHoldOrders: resp.holdN,
      waitingForPayNow: snap.waitingForPayNow, oldestWaitDays: snap.oldestWaitDays,
      followUpsOverdue: snap.followUpsOverdue,
      rankValue: rankOf(valueBy), rankOrders: rankOf(ordersBy), rankCollected: rankOf(collectedBy)
    }
  };
}

function cdCount_(reader, who, test) {
  if (!reader) return 0;
  try { return reader().filter(function (x) { return x.ownerCode === who && test(x); }).length; }
  catch (e) { Logger.log('perf count failed: ' + e); return 0; }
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
