/**
 * Sales team (29 Dec 2026, Hari)
 * ==============================
 * A CRE can lead other CREs. Leading is not a new role: the head keeps the CRE
 * role, their own orders and the whole CRE page, and gets a "My team" tab on
 * top (sales_team.html). Who reports to whom is set by an Admin on the Admin
 * page (sales_team_admin.html), so people can be added or moved at any time.
 *
 * TARGETS come from the head's own monthly commitment, see SalesCommit.js.
 * The comparisons with last week, last month and a person's own past orders
 * are in SalesProducts.js.
 *
 * VIEW ONLY: the head sees the team's figures and orders. Acting on an order
 * still goes through requireCanAct_ (owner, leave cover, granted access or
 * Admin), which knows nothing about teams. Approvals are unchanged.
 *
 * TAB (created on first save): Sales Team
 *   Staff Code | Reports To | Updated By | Updated At
 *
 * The figures use the same rules as My performance (CreDash.js): orders by Date
 * Logged without cancelled ones, collections from the Activity Log.
 */
var ST_TEAM_SHEET = 'Sales Team';
var ST_TEAM_HEADERS = ['Staff Code', 'Reports To', 'Updated By', 'Updated At'];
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

// ---------------- Admin ----------------
function getSalesTeamAdmin_() {
  var staffMap = getStaffMap_(true), rt = stReportsTo_(staffMap), heads = {};
  Object.keys(rt).forEach(function (c) { heads[rt[c]] = true; });
  return { cres: Object.keys(staffMap).map(function (k) { return staffMap[k]; })
    .filter(function (s) { return s.active && s.role === 'CRE'; })
    .map(function (s) { return { code: s.code, name: s.name, reportsTo: rt[s.code] || '', leads: !!heads[s.code] }; }) };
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

// ---------------- The head ----------------
/** Does the signed-in person lead a team? Cheap: the CRE page asks on every sign-in. */
function getMyTeamInfo_() {
  var me = CURRENT_STAFF_, staffMap = getStaffMap_(false);
  if (me.role === 'CRE') return { leads: stTeamOf_(me.code, staffMap).length > 0 };
  var rt = stReportsTo_(staffMap);
  return { leads: Object.keys(rt).length > 0 }; // an Admin may look at any team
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
  var rows = scRead_(), commit = scVersion_(rows, head, month), last = scVersion_(rows, head, stMonthShift_(month, -1));

  var dayMs = cdDayStartMs_(today, tz), nowMs = Date.now();
  var dow = Number(Utilities.formatDate(new Date(dayMs), tz, 'u')); // 1 = Monday
  var W = { today: dayMs, week: dayMs - (dow - 1) * 86400000 };
  var mA = cdDayStartMs_(month + '-01', tz), mB = cdDayStartMs_(stMonthShift_(month, 1) + '-01', tz);

  var P = {};
  [head].concat(codes).forEach(function (c) {
    P[c] = { code: c, name: staffMap[c].name, isHead: c === head, target: commit && commit.overall[c] || null,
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

  var sales = spSales_(orderRows, staffMap);
  var people = [head].concat(codes).map(function (c) {
    var own = sales.filter(function (o) { return o.owner === c; });
    P[c].products = spProgress_(scLinesOf_(commit, c), own, mA, mB);
    P[c].compare = spPersonCompare_(own, month, W.week, nowMs, tz);
    P[c].orders.sort(function (a, b) { return (b.why ? 1 : 0) - (a.why ? 1 : 0) || b.loggedMs - a.loggedMs; });
    return P[c];
  });
  return {
    head: { code: head, name: staffMap[head].name }, isMe: head === me.code,
    heads: me.role === 'CRE' ? [] : heads.map(function (h) { return { code: h, name: staffMap[h].name }; }),
    month: month, months: [-2, -1, 0, 1, 2].map(function (n) { return stMonthShift_(stThisMonth_(), n); }),
    categories: scCategories_(head), catalog: getProductList_().map(function (p) { return String(p).trim(); }), canCommit: head === me.code && stEditable_(month),
    commit: commit && { version: commit.version, at: Utilities.formatDate(new Date(commit.atMs), tz, 'dd-MMM, hh:mm a'), lines: commit.lines, overall: commit.overall },
    lastCommit: last && { lines: last.lines, overall: last.overall },
    gone: commit ? commit.lines.map(function (l) { return l.code; }).concat(Object.keys(commit.overall)).filter(function (c, i, a) { return !P[c] && a.indexOf(c) === i; })
      .map(function (c) { return staffMap[c] ? staffMap[c].name : c; }) : [],
    team: scTeamTotal_(commit), directors: scDirectors_(staffMap).map(function (s) { return s.name; }),
    people: people, asOf: Utilities.formatDate(new Date(), tz, 'dd-MMM, hh:mm a')
  };
}

// ---------------- Wiring ----------------
function salesTeamApiMap_() {
  var map = {
    getSalesTeamAdmin: { fn: getSalesTeamAdmin_, roles: [] },
    setReportsTo:      { fn: setReportsTo_,      roles: [], log: 'Set who a CRE reports to' },
    getMyTeamInfo:     { fn: getMyTeamInfo_,     roles: ['CRE'] },
    getSalesTeam:      { fn: getSalesTeam_,      roles: ['CRE'] }
  };
  var commit = salesCommitApiMap_();
  for (var k in commit) map[k] = commit[k];
  return map;
}
function salesTeamActivityDetail_(fnName, a, result) {
  if (fnName === 'setReportsTo') return result.staffName + (result.headName ? ' reports to ' + result.headName : ' – no longer in a team');
  if (fnName === 'commitSalesTargets' || fnName === 'emailSalesCommitment') return result.month + ', version ' + result.version + (result.emailedTo.length ? ', emailed to ' + result.emailedTo.join(', ') : ', not emailed');
  return '';
}
