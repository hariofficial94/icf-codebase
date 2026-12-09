/**
 * COMING UP -- orders Accounts hasn't verified yet, shown to Ops (9 Dec 2026, Hari)
 * ================================================================================
 * WHY: Ops only saw an order once Accounts verified the payment, so a slow
 * verification became a slow dispatch. Ops now sees every order the CRE has
 * logged ("Logged" status) in a lane of its own, so they can plan the
 * delivery informally -- and nudge Accounts when one is holding them up.
 *
 * WHAT OPS CAN DO HERE: look, and nudge. Nothing else. No pick-up, no
 * Internal PO, no CRM PO, no amounts -- those still start only when Accounts
 * verifies and the order moves to "New orders" (getOpsOrder_ already holds the
 * purchase orders back until pick-up). Flipkart orders aren't listed: they
 * skip Accounts and go straight to Ops.
 *
 * NUDGE ACCOUNTS (opsNudgeAccounts): emails the active Accounts staff that Ops
 * is waiting on this order, and marks it on the Accounts beta page ("Ops is
 * waiting"). If the CRE still hasn't uploaded the CRM PO / customer PO --
 * which is what blocks Accounts -- the CRE gets the nudge too. One nudge per
 * order every OPS_NUDGE_COOLDOWN_MIN minutes, so it can't turn into spam.
 * Nudges are kept in Script Properties (key OPSNUDGE_<tracker id>), not in a
 * new tracker column, so no sheet changes are needed; a verified or cancelled
 * order's nudge is simply ignored and cleaned up on the next nudge sweep.
 */
var OPS_NUDGE_COOLDOWN_MIN = 120;
var OPS_NUDGE_PREFIX = 'OPSNUDGE_';

/** All current nudges: { trackerIdLower: { at: ms, by: name } } */
function opsNudges_() {
  var props = PropertiesService.getScriptProperties().getProperties(), out = {};
  Object.keys(props).forEach(function (k) {
    if (k.indexOf(OPS_NUDGE_PREFIX) !== 0) return;
    try {
      var v = JSON.parse(props[k]);
      v.key = k; v.id = k.slice(OPS_NUDGE_PREFIX.length);
      out[v.id.toLowerCase()] = v;
    } catch (e) {}
  });
  return out;
}

function opsNudgeView_(n, now) {
  if (!n || !n.at) return null;
  var waitMin = Math.max(0, Math.ceil((n.at + OPS_NUDGE_COOLDOWN_MIN * 60000 - now) / 60000));
  return { at: opsFmt_(new Date(n.at)), by: n.by || '', count: n.count || 1, againInMin: waitMin };
}

/** Ops: the orders logged but not yet verified. */
function getOpsIncoming_() {
  var data = opsReadOrders_();
  var now = Date.now();
  var nudges = opsNudges_();
  var locks = (typeof pendingLockSet_ === 'function') ? pendingLockSet_() : {};
  var lines = {};
  try {
    getAllLineItems_().forEach(function (it) {
      var k = String(it.trackerId).toLowerCase();
      (lines[k] = lines[k] || []).push({ product: it.product, quantity: it.quantity });
    });
  } catch (e) { Logger.log('incoming line items failed: ' + e); }
  var out = [];
  data.rows.forEach(function (o) {
    if (String(o.get('Status') || '') !== 'Logged') return;
    if (normalizeOrderType_(o.get('Order Type')) === ORDER_TYPE_FLIPKART) return;
    var id = String(o.get('Tracker ID')), key = id.toLowerCase();
    var loggedMs = opsMs_(o.get('Date Logged')) || 0;
    var docs = docsInfo_({ 'Status': 'Logged', 'Payment Terms Type': o.get('Payment Terms Type'),
      'CRM PO URL': o.get('CRM PO URL'), 'Customer PO URL': o.get('Customer PO URL') });
    var reqDate = o.get('Customer Requested Delivery Date');
    out.push({
      trackerId: id,
      institution: String(o.get('Institution / Customer') || ''),
      location: [o.get('District'), o.get('State')].filter(function (x) { return String(x || '').trim(); }).join(', ') +
        (o.get('Pincode') ? ' – ' + o.get('Pincode') : ''),
      priority: normalizePriority_(o.get('Priority Level')),
      dispatchType: normalizeDispatchType_(o.get('Dispatch Type')),
      orderType: normalizeOrderType_(o.get('Order Type')),
      daccTransporter: String(o.get('DACC Transporter') || ''),
      requestedDelivery: opsFmtDate_(reqDate),
      daysUntilDelivery: computeDaysUntilDate(reqDate),
      creName: String(o.get('CRE Name') || ''),
      loggedAt: opsFmt_(o.get('Date Logged')),
      loggedMs: loggedMs,
      hoursWaiting: loggedMs ? Math.floor(opsWorkingHours_(loggedMs, now)) : null,
      products: lines[key] || [],
      hasSpec: !!String(o.get('Spec Description') || '').trim(),
      docsMissing: docs.missing.join(' and '), // the CRE has to upload these before Accounts can verify
      locked: locks[key] || '',
      nudge: opsNudgeView_(nudges[key], now)
    });
  });
  // High priority first, then wanted soonest (no date last), then the one waiting longest.
  out.sort(function (a, b) {
    var rank = { High: 0, Medium: 1, Normal: 2 };
    var pa = rank[a.priority] === undefined ? 2 : rank[a.priority], pb = rank[b.priority] === undefined ? 2 : rank[b.priority];
    var da = a.daysUntilDelivery === null ? 9999 : a.daysUntilDelivery, db = b.daysUntilDelivery === null ? 9999 : b.daysUntilDelivery;
    return pa - pb || da - db || a.loggedMs - b.loggedMs;
  });
  return { items: out, cooldownMin: OPS_NUDGE_COOLDOWN_MIN };
}

/** Ops: "Nudge Accounts" on an order that isn't verified yet. form = { trackerId } */
function opsNudgeAccounts_(form) {
  var me = CURRENT_STAFF_;
  var sheet = getSheet();
  var row = findRowByTrackerId(sheet, String((form && form.trackerId) || '').trim());
  if (row === -1) throw new Error('Order not found.');
  var f = getRowFields(sheet, row, ['Tracker ID', 'Institution / Customer', 'Status', 'CRE Name', 'CRE Code', 'Payment Terms Type',
    'CRM PO URL', 'Customer PO URL', 'Customer Requested Delivery Date', 'Date Logged', 'Priority Level']);
  var id = String(f['Tracker ID']);
  if (f['Status'] !== 'Logged') throw new Error('Accounts has already dealt with this order – it’s at "' + f['Status'] + '" now.');

  var props = PropertiesService.getScriptProperties(), key = OPS_NUDGE_PREFIX + id;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var prev = null, now = Date.now();
  try {
    try { prev = JSON.parse(props.getProperty(key) || 'null'); } catch (e) { prev = null; }
    if (prev && prev.at && now - prev.at < OPS_NUDGE_COOLDOWN_MIN * 60000) {
      var left = Math.ceil((prev.at + OPS_NUDGE_COOLDOWN_MIN * 60000 - now) / 60000);
      throw new Error((prev.by || 'Ops') + ' nudged Accounts about this at ' + opsFmt_(new Date(prev.at)) + '. You can nudge again in ' + left + ' min.');
    }
    props.setProperty(key, JSON.stringify({ at: now, by: me.name, count: ((prev && prev.count) || 0) + 1 }));
  } finally {
    lock.releaseLock();
  }
  opsNudgeSweep_(); // drop nudges for orders that have moved on

  var staffMap = getStaffMap_(false);
  var docs = docsInfo_({ 'Status': 'Logged', 'Payment Terms Type': f['Payment Terms Type'], 'CRM PO URL': f['CRM PO URL'], 'Customer PO URL': f['Customer PO URL'] });
  var wanted = opsFmtDate_(f['Customer Requested Delivery Date']);
  var who = me.name + ' (Ops)';
  var accounts = Object.keys(staffMap).map(function (k) { return staffMap[k]; })
    .filter(function (s) { return s.active && s.role === 'Accounts'; }).map(staffRecipient_);
  var url = appUrl_();
  var line = id + ' – ' + f['Institution / Customer'] + (wanted ? ', wanted by ' + wanted : '') +
    (normalizePriority_(f['Priority Level']) !== 'Normal' ? ' (' + normalizePriority_(f['Priority Level']) + ' priority)' : '');
  var sent = notify_('OPS_NUDGE_ACCOUNTS', id, accounts, {
    email: true,
    subject: 'Ops is waiting: please verify ' + id,
    text: who + ' is waiting to start on ' + line + '. It was logged ' + opsFmt_(f['Date Logged']) +
      ' and is still waiting for the payment to be verified.' + (docs.missing.length ? ' Note: the CRE hasn’t uploaded the ' + docs.missing.join(' and ') + ' yet.' : ''),
    link: url ? url + '?page=accounts-beta' : '', linkLabel: 'Open Accounts'
  });
  var toCre = 0;
  if (docs.missing.length) {
    var owner = staffMap[resolveOwnerCode_(f['CRE Code'], f['CRE Name'], staffMap)];
    if (owner && owner.active) toCre = notify_('OPS_NUDGE_CRE_DOCS', id, [staffRecipient_(owner)], {
      email: true,
      subject: 'Upload the ' + docs.missing.join(' and ') + ' for ' + id,
      text: who + ' is waiting on ' + line + '. Accounts can’t verify it until you upload the ' + docs.missing.join(' and ') + '.',
      link: url ? url + '?page=cre-beta' : '', linkLabel: 'Open the CRE page'
    });
  }
  return { trackerId: id, at: opsFmt_(new Date(now)), emailed: sent, creToo: docs.missing.length ? toCre > 0 : false,
           docsMissing: docs.missing.join(' and ') };
}

/** Removes nudges for orders no longer waiting on Accounts. Cheap: reads one column. */
function opsNudgeSweep_() {
  try {
    var nudges = opsNudges_();
    var ids = Object.keys(nudges);
    if (!ids.length) return;
    var sheet = getSheet();
    var props = PropertiesService.getScriptProperties();
    ids.forEach(function (k) {
      var n = nudges[k];
      var row = findRowByTrackerId(sheet, n.id);
      var st = row === -1 ? '' : String(getRowFields(sheet, row, ['Status'])['Status'] || '');
      if (st !== 'Logged') props.deleteProperty(n.key);
    });
  } catch (e) { Logger.log('ops nudge sweep: ' + e); }
}

/** For the Accounts page: { trackerIdLower: { at, by, count } } of orders Ops is waiting on. */
function opsNudgesForAccounts_() {
  var n = opsNudges_(), out = {};
  Object.keys(n).forEach(function (k) { out[k] = { at: opsFmt_(new Date(n[k].at)), by: n[k].by || '', count: n[k].count || 1 }; });
  return out;
}

function opsIncomingApiMap_() {
  return {
    getOpsIncoming:    { fn: getOpsIncoming_,    roles: ['Ops'] },
    opsNudgeAccounts:  { fn: opsNudgeAccounts_,  roles: ['Ops'], log: 'Nudged Accounts to verify' }
  };
}
