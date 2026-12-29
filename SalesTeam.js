/**
 * Sales team + monthly targets (29 Dec 2026, Hari)
 * ================================================
 * A CRE can lead other CREs. Leading is not a new role: the head keeps the CRE
 * role, their own orders and the whole CRE page, and gets a "My team" tab on
 * top (sales_team.html). Who reports to whom is set by an Admin on the Admin
 * page (sales_team_admin.html), so people can be added or moved at any time.
 *
 * TARGETS, per calendar month, on two measures: order value logged and money
 * collected.
 *   1. An Admin sets the TEAM target for the head.
 *   2. The head splits it: a share for each person. Whatever isn't given out
 *      stays with the head, so the parts always add up to the team target.
 *   Past months can't be changed. If an Admin lowers a team target below what
 *   the head has given out, the head's own part is 0 and the page says how
 *   much too much is given out.
 *
 * VIEW ONLY: the head sees the team's figures and orders. Acting on an order
 * still goes through requireCanAct_ (owner, leave cover, granted access or
 * Admin), which knows nothing about teams. Approvals are unchanged.
 *
 * Targets on single products, and the comparisons with last week, last month
 * and a person's own past orders, are in SalesProducts.js.
 *
 * TABS (created on first save, nothing to set up by hand):
 *   Sales Team     Staff Code | Reports To | Updated By | Updated At
 *   Sales Targets  Month | Kind (Team/Member) | Head Code | Staff Code |
 *                  Order Value Target | Collection Target | Set By | Set At
 *
 * The figures use the same rules as My performance (CreDash.js): orders by Date
 * Logged without cancelled ones, collections from the Activity Log.
 */
var ST_TEAM_SHEET = 'Sales Team';
var ST_TEAM_HEADERS = ['Staff Code', 'Reports To', 'Updated By', 'Updated At'];
var ST_TARGET_SHEET = 'Sales Targets';
var ST_TARGET_HEADERS = ['Month', 'Kind', 'Head Code', 'Staff Code', 'Order Value Target', 'Collection Target', 'Set By', 'Set At'];
var ST_MAX_TARGET = 1e10;
var ST_MONTHS_AHEAD = 2;

// ---------------- Tabs ----------------
function stSheet_(name, headers) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}
function stRows_(name, width) {
  var sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(name); // reading never creates the tab
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
}
function stCode_(v) { return String(v || '').trim().toUpperCase(); }

/** { staffCode: headCode }, only where both are active CREs. */
function stReportsTo_(staffMap) {
  var out = {};
  function ok(c) { return staffMap[c] && staffMap[c].active && staffMap[c].role === 'CRE'; }
  stRows_(ST_TEAM_SHEET, ST_TEAM_HEADERS.length).forEach(function (r) {
    var code = stCode_(r[0]), head = stCode_(r[1]);
    if (code && head && code !== head && ok(code) && ok(head)) out[code] = head;
  });
  return out;
}
/** Staff codes reporting to this person, by name. */
function stTeamOf_(headCode, staffMap) {
  var rt = stReportsTo_(staffMap);
  return Object.keys(rt).filter(function (c) { return rt[c] === headCode; })
    .sort(function (a, b) { return staffMap[a].name < staffMap[b].name ? -1 : 1; });
}

function stReadTargets_() {
  var tz = Session.getScriptTimeZone();
  return stRows_(ST_TARGET_SHEET, ST_TARGET_HEADERS.length).map(function (r, i) {
    return { row: i + 2,
      month: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM') : String(r[0] || '').trim(),
      kind: String(r[1] || ''), head: stCode_(r[2]), code: stCode_(r[3]),
      value: Number(r[4]) || 0, collect: Number(r[5]) || 0, by: String(r[6] || '') };
  });
}

/**
 * One team's targets for a month: { team, members: { code: t }, own, overValue, overCollect },
 * each t = { value, collect } or null when not set. own = what the head keeps.
 */
function stTargets_(rows, headCode, memberCodes, month) {
  var team = null, members = {}, sumV = 0, sumC = 0;
  memberCodes.forEach(function (c) { members[c] = null; });
  rows.forEach(function (r) {
    if (r.month !== month || r.head !== headCode) return;
    if (r.kind === 'Team') team = { value: r.value, collect: r.collect, by: r.by };
    else if (r.kind === 'Member' && members.hasOwnProperty(r.code)) members[r.code] = { value: r.value, collect: r.collect };
  });
  memberCodes.forEach(function (c) { if (members[c]) { sumV += members[c].value; sumC += members[c].collect; } });
  return {
    team: team, members: members,
    own: team ? { value: Math.max(0, team.value - sumV), collect: Math.max(0, team.collect - sumC) } : null,
    overValue: team ? Math.max(0, sumV - team.value) : 0,
    overCollect: team ? Math.max(0, sumC - team.collect) : 0
  };
}

/** One person's own target for a month (My performance shows it), or null. */
function stPersonalTarget_(code, month, staffMap) {
  var rt = stReportsTo_(staffMap), head = rt[code] || code;
  var team = Object.keys(rt).filter(function (c) { return rt[c] === head; });
  if (!team.length) return null;
  var t = stTargets_(stReadTargets_(), head, team, month);
  if (!t.team) return null; // the split means nothing until there is a team target
  var mine = code === head ? t.own : t.members[code];
  return mine && (mine.value || mine.collect) ? { value: mine.value, collect: mine.collect } : null;
}

// ---------------- Checks ----------------
function stMonthShift_(month, n) {
  var p = month.split('-').map(Number), i = p[0] * 12 + p[1] - 1 + n;
  return Math.floor(i / 12) + '-' + ('0' + (i % 12 + 1)).slice(-2);
}
function stThisMonth_() { return todayYmd_().slice(0, 7); }
function stMonth_(v) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || '')) ? String(v) : stThisMonth_(); }
function stEditable_(month) { return month >= stThisMonth_() && month <= stMonthShift_(stThisMonth_(), ST_MONTHS_AHEAD); }
function stRequireEditable_(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw new Error('Choose a month.');
  if (!stEditable_(month)) throw new Error('Targets can be set for this month and the next ' + ST_MONTHS_AHEAD + ' months only.');
  return month;
}
/** '' or a whole number of rupees; commas allowed. */
function stAmount_(v, label) {
  var s = String(v === null || v === undefined ? '' : v).replace(/[,\s₹]/g, '');
  if (s === '') return 0;
  if (!/^\d+(\.\d+)?$/.test(s) || Number(s) > ST_MAX_TARGET) throw new Error('Enter the ' + label + ' as an amount in rupees.');
  return Math.round(Number(s));
}
function stLocked_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function stWho_() { return CURRENT_STAFF_.name + ' (' + CURRENT_STAFF_.code + ')'; }

/** Adds or replaces one target row. The month is kept as text, or Sheets turns 2026-12 into a date. */
function stSaveTarget_(rows, month, kind, head, code, value, collect) {
  var sheet = stSheet_(ST_TARGET_SHEET, ST_TARGET_HEADERS);
  var hit = rows.filter(function (r) { return r.month === month && r.kind === kind && r.head === head && r.code === code; })[0];
  var vals = [month, kind, head, code, value, collect, stWho_(), new Date()];
  if (!hit) { appendRowText_(sheet, vals, [1]); return; }
  sheet.getRange(hit.row, 1).setNumberFormat('@');
  sheet.getRange(hit.row, 1, 1, vals.length).setValues([vals]);
}

// ---------------- Admin ----------------
/** form = { month } */
function getSalesTeamAdmin_(form) {
  var month = stMonth_(form && form.month), staffMap = getStaffMap_(true);
  var rt = stReportsTo_(staffMap), rows = stReadTargets_(), heads = {};
  Object.keys(rt).forEach(function (c) { heads[rt[c]] = true; });
  var months = [];
  for (var i = -1; i <= ST_MONTHS_AHEAD; i++) months.push(stMonthShift_(stThisMonth_(), i));
  return {
    month: month, months: months, editable: stEditable_(month),
    cres: Object.keys(staffMap).map(function (k) { return staffMap[k]; })
      .filter(function (s) { return s.active && s.role === 'CRE'; })
      .map(function (s) { return { code: s.code, name: s.name, reportsTo: rt[s.code] || '', leads: !!heads[s.code] }; }),
    teams: Object.keys(heads).map(function (h) {
      var codes = stTeamOf_(h, staffMap), t = stTargets_(rows, h, codes, month);
      return { code: h, name: staffMap[h].name, team: t.team, own: t.own, overValue: t.overValue, overCollect: t.overCollect,
        members: codes.map(function (c) { return { code: c, name: staffMap[c].name, target: t.members[c] }; }) };
    })
  };
}

/** Admin: form = { staffCode, reportsTo } -- blank reportsTo takes the person out of the team. */
function setReportsTo_(form) {
  form = form || {};
  return stLocked_(function () {
    var staffMap = getStaffMap_(true), code = stCode_(form.staffCode), head = stCode_(form.reportsTo);
    var isCre = function (c) { return staffMap[c] && staffMap[c].active && staffMap[c].role === 'CRE'; };
    if (!isCre(code)) throw new Error('Choose an active CRE.');
    var rt = stReportsTo_(staffMap);
    if (head) {
      if (!isCre(head)) throw new Error('The sales head must be an active CRE.');
      if (head === code) throw new Error('Someone can’t report to themselves.');
      if (rt[head]) throw new Error(staffMap[head].name + ' reports to ' + staffMap[rt[head]].name + ', so can’t lead a team as well.');
      if (Object.keys(rt).some(function (c) { return rt[c] === code; })) throw new Error(staffMap[code].name + ' leads a team, so can’t report to someone else. Move the team first.');
    }
    var sheet = stSheet_(ST_TEAM_SHEET, ST_TEAM_HEADERS), row = 0;
    stRows_(ST_TEAM_SHEET, 1).forEach(function (r, i) { if (stCode_(r[0]) === code) row = i + 2; });
    var vals = [code, head, stWho_(), new Date()];
    sheet.getRange(row || sheet.getLastRow() + 1, 1, 1, vals.length).setValues([vals]);
    return { staffName: staffMap[code].name, headName: head ? staffMap[head].name : '' };
  });
}

/** Admin: form = { headCode, month, value, collect } */
function setTeamTarget_(form) {
  form = form || {};
  return stLocked_(function () {
    var staffMap = getStaffMap_(true), head = stCode_(form.headCode), month = stRequireEditable_(form.month);
    if (!stTeamOf_(head, staffMap).length) throw new Error('Nobody reports to this person yet.');
    var v = stAmount_(form.value, 'order value target'), c = stAmount_(form.collect, 'collection target');
    if (!v && !c) throw new Error('Enter at least one target.');
    stSaveTarget_(stReadTargets_(), month, 'Team', head, head, v, c);
    return { headName: staffMap[head].name, month: month, value: v, collect: c };
  });
}

// ---------------- The head ----------------
/** Does the signed-in person lead a team? Cheap: the CRE page asks on every sign-in. */
function getMyTeamInfo_() {
  var me = CURRENT_STAFF_, staffMap = getStaffMap_(false);
  if (me.role === 'CRE') return { leads: stTeamOf_(me.code, staffMap).length > 0 };
  var rt = stReportsTo_(staffMap);
  return { leads: Object.keys(rt).length > 0 }; // an Admin may look at any team
}

/** The head's split: form = { month, shares: [{ staffCode, value, collect }] } */
function setTeamShares_(form) {
  form = form || {};
  return stLocked_(function () {
    var me = CURRENT_STAFF_, staffMap = getStaffMap_(true), month = stRequireEditable_(form.month);
    var codes = stTeamOf_(me.code, staffMap);
    if (!codes.length) throw new Error('Only the sales head can split the target.');
    var rows = stReadTargets_(), t = stTargets_(rows, me.code, codes, month);
    if (!t.team) throw new Error('The admin hasn’t set the team target for this month yet.');
    var given = {};
    (form.shares || []).forEach(function (s) {
      var code = stCode_(s.staffCode);
      if (codes.indexOf(code) === -1) throw new Error('That person isn’t in your team any more. Refresh and try again.');
      given[code] = { value: stAmount_(s.value, 'order value target for ' + staffMap[code].name),
                      collect: stAmount_(s.collect, 'collection target for ' + staffMap[code].name) };
    });
    var sumV = 0, sumC = 0;
    codes.forEach(function (c) { var x = given[c] || t.members[c]; if (x) { sumV += x.value; sumC += x.collect; } });
    if (sumV > t.team.value) throw new Error('The order value shares add up to more than the team target.');
    if (sumC > t.team.collect) throw new Error('The collection shares add up to more than the team target.');
    Object.keys(given).forEach(function (c) { stSaveTarget_(rows, month, 'Member', me.code, c, given[c].value, given[c].collect); });
    return { month: month, summary: Object.keys(given).map(function (c) { return staffMap[c].name + ' Rs. ' + given[c].value + ' / ' + given[c].collect; }).join(', ') };
  });
}

/** The My team tab. form = { month, headCode } -- headCode is for an Admin only. */
function getSalesTeam_(form) {
  form = form || {};
  var me = CURRENT_STAFF_, tz = Session.getScriptTimeZone(), staffMap = getStaffMap_(false);
  var rt = stReportsTo_(staffMap), heads = [];
  Object.keys(rt).forEach(function (c) { if (heads.indexOf(rt[c]) === -1) heads.push(rt[c]); });
  var head = me.code;
  if (me.role !== 'CRE') head = heads.indexOf(stCode_(form.headCode)) !== -1 ? stCode_(form.headCode) : heads[0];
  if (!head || heads.indexOf(head) === -1) throw new Error('Nobody reports to you yet. The admin sets this on the Admin page.');
  var codes = stTeamOf_(head, staffMap), month = stMonth_(form.month), today = todayYmd_();
  var t = stTargets_(stReadTargets_(), head, codes, month);

  var dayMs = cdDayStartMs_(today, tz), nowMs = Date.now();
  var dow = Number(Utilities.formatDate(new Date(dayMs), tz, 'u')); // 1 = Monday
  var W = { today: dayMs, week: dayMs - (dow - 1) * 86400000 };
  var mA = cdDayStartMs_(month + '-01', tz), mB = cdDayStartMs_(stMonthShift_(month, 1) + '-01', tz);

  var P = {};
  [head].concat(codes).forEach(function (c) {
    P[c] = { code: c, name: staffMap[c].name, isHead: c === head, target: c === head ? t.own : t.members[c],
      today: { orders: 0, value: 0 }, week: { orders: 0, value: 0 }, month: { orders: 0, value: 0, collected: 0 },
      outstanding: 0, outstandingOrders: 0, attention: { pay: 0, delivery: 0, docs: 0 }, orders: [] };
  });
  var ownerOf = {}, orderRows = opsReadOrders_().rows;
  orderRows.forEach(function (o) {
    var p = P[resolveOwnerCode_(o.get('CRE Code'), o.get('CRE Name'), staffMap)];
    if (!p) return;
    var id = String(o.get('Tracker ID')), status = String(o.get('Status') || '');
    ownerOf[id.toLowerCase()] = p.code; // cancelled too: money that came in still counts, as in My performance
    if (isCancelledStatus_(status)) return;
    var total = Number(o.get('Total Order Value')) || 0, logged = cdMs_(o.get('Date Logged'));
    if (logged >= W.today) { p.today.orders++; p.today.value += total; }
    if (logged >= W.week) { p.week.orders++; p.week.value += total; }
    if (logged >= mA && logged < mB) { p.month.orders++; p.month.value += total; }

    var dstat = String(o.get('Delivery Status') || ''), dispatched = isDispatchedStatus_(status);
    var flip = normalizeOrderType_(o.get('Order Type')) === 'Flipkart';
    var balance = flip ? 0 : computeBalanceDue(total, o.get('Advance Received'));
    if (balance > 0) { p.outstanding += balance; p.outstandingOrders++; }
    if (dispatched && (dstat === 'Delivered' || dstat === 'Returned')) return; // finished

    var why = '';
    if (status === STATUS_READY_PAY || status === STATUS_HOLD_BALANCE) { why = 'Waiting for the customer’s payment'; p.attention.pay++; }
    else if (dispatched) {
      var out = cdMs_(o.get('Gate Out Timestamp')) || cdMs_(o.get('Dispatch Timestamp'));
      if (out && nowMs - out > 3 * 86400000) { why = 'Dispatched over 3 days ago, delivery not updated'; p.attention.delivery++; }
    } else if (status === 'Logged') {
      var miss = docsInfo_({ 'Status': status, 'Payment Terms Type': o.get('Payment Terms Type'), 'CRM PO URL': o.get('CRM PO URL'), 'Customer PO URL': o.get('Customer PO URL') }).missing;
      if (miss.length) { why = miss.join(' and ') + ' not uploaded'; p.attention.docs++; }
    }
    p.orders.push({ trackerId: id, institution: String(o.get('Institution / Customer') || ''), status: status, deliveryStatus: dstat,
      total: total, balance: balance, loggedMs: logged, why: why });
  });

  var log = SpreadsheetApp.openById(SHEET_ID).getSheetByName(ACTIVITY_LOG_SHEET_NAME);
  if (log && log.getLastRow() >= 2) {
    log.getRange(2, 1, log.getLastRow() - 1, 7).getValues().forEach(function (r) {
      var ms = cdMs_(r[0]);
      if (ms < mA || ms >= mB) return;
      var owner = ownerOf[String(r[5] || '').toLowerCase()];
      if (owner) P[owner].month.collected += cdPaymentAmount_(String(r[4] || ''), String(r[6] || ''));
    });
  }

  var sales = spSales_(orderRows, staffMap), pt = spReadTargets_(), before = stMonthShift_(month, -1);
  var people = [head].concat(codes).map(function (c) {
    var own = sales.filter(function (o) { return o.owner === c; });
    P[c].products = spProgress_(spTargetsOf_(pt, head, c, month), own, mA, mB);
    P[c].lastProducts = spTargetsOf_(pt, head, c, before); // offered as a starting point
    P[c].compare = spPersonCompare_(own, month, W.week, nowMs, tz);
    P[c].orders.sort(function (a, b) { return (b.why ? 1 : 0) - (a.why ? 1 : 0) || b.loggedMs - a.loggedMs; });
    return P[c];
  });
  return {
    head: { code: head, name: staffMap[head].name }, isMe: head === me.code,
    heads: me.role === 'CRE' ? [] : heads.map(function (h) { return { code: h, name: staffMap[h].name }; }),
    month: month, months: [-2, -1, 0, 1, 2].map(function (n) { return stMonthShift_(stThisMonth_(), n); }),
    catalog: getProductList_().map(function (p) { return String(p).trim(); }), canSetProducts: head === me.code && stEditable_(month),
    canSplit: head === me.code && stEditable_(month) && !!t.team,
    team: t.team ? { value: t.team.value, collect: t.team.collect } : null, overValue: t.overValue, overCollect: t.overCollect,
    people: people, asOf: Utilities.formatDate(new Date(), tz, 'dd-MMM, hh:mm a')
  };
}

// ---------------- Wiring ----------------
function salesTeamApiMap_() {
  return {
    getSalesTeamAdmin: { fn: getSalesTeamAdmin_, roles: [] },
    setReportsTo:      { fn: setReportsTo_,      roles: [], log: 'Set who a CRE reports to' },
    setTeamTarget:     { fn: setTeamTarget_,     roles: [], log: 'Set team target' },
    getMyTeamInfo:     { fn: getMyTeamInfo_,     roles: ['CRE'] },
    getSalesTeam:      { fn: getSalesTeam_,      roles: ['CRE'] },
    setTeamShares:     { fn: setTeamShares_,     roles: ['CRE'], log: 'Split team target' },
    setProductTargets: { fn: setProductTargets_, roles: ['CRE'], log: 'Set product targets' }
  };
}
function salesTeamActivityDetail_(fnName, a, result) {
  if (fnName === 'setReportsTo') return result.staffName + (result.headName ? ' reports to ' + result.headName : ' – no longer in a team');
  if (fnName === 'setTeamTarget') return result.headName + ', ' + result.month + ': order value Rs. ' + result.value + ', collection Rs. ' + result.collect;
  if (fnName === 'setTeamShares') return result.month + ' (order value / collection): ' + result.summary;
  if (fnName === 'setProductTargets') return result.staffName + ', ' + result.month + ': ' + result.summary;
  return '';
}
