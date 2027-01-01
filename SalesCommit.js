/**
 * The sales head's monthly commitment (29 Dec 2026, Hari)
 * =======================================================
 * The sales head agrees the month's numbers with the director, then enters them
 * on the My team tab: how many pieces (or how much order value) of each product
 * category the team will sell, and who sells it. Overall order value and collection per
 * person can be added too. The admin sets no targets.
 *
 * Every "Commit" is saved as a new version, so nothing is overwritten: the
 * latest version is the target, the earlier ones stay in the tab. Each version
 * is emailed as a PDF to every active Director with an email in the Staff tab;
 * a revision shows the earlier numbers next to the new ones.
 *
 * A COMMITTED NUMBER CAN ONLY GO UP (1 Jan 2027): from the first commit until the
 * month is over, no person's number and no team total can be reduced or removed.
 * Adding categories or raising numbers is fine. See scNoReduction_.
 *
 * CATEGORIES (1 Jan 2027, SalesCategories.js): a target is for a category the head
 * made, such as Premium, and any mix of its products counts. Each commitment keeps
 * its own copy of a category's products, so regrouping later never changes what
 * counts towards a number already committed.
 *
 * MINIMUM AND TARGET (1 Jan 2027): each category goes to a CRE with a minimum, the
 * least the company expects in a month, and a target, what the CRE commits to as
 * the month starts. The minimum is in the same unit as the target and never above
 * it. It can be left empty. Next month's form starts with this month's minimums.
 *
 * Each CRE sees their own part on the CRE page (sales_target_strip.html) and in
 * My performance. Selling other products is fine and counts towards the
 * overall order value, not towards a category's number.
 *
 * TAB (created on first commit): Sales Commitments
 *   Month | Version | Head Code | Staff Code | Kind (Category/Overall) | Category |
 *   Quantity | Order Value | Collection | Committed By | Committed At | Products | Minimum
 *   Products = what is in the category, one per line. A row of the older kind
 *   "Product" has none and is read as a category of that one product.
 *
 * Quantity = pieces, not orders: an order for 25 toilets counts as 25.
 */
var SC_SHEET = 'Sales Commitments';
var SC_HEADERS = ['Month', 'Version', 'Head Code', 'Staff Code', 'Kind', 'Category', 'Quantity', 'Order Value', 'Collection', 'Committed By', 'Committed At', 'Products', 'Minimum'];
var SC_MAX_LINES = 400;

function scRead_() {
  var tz = Session.getScriptTimeZone();
  return stRows_(SC_SHEET, SC_HEADERS.length).map(function (r) {
    return { month: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM') : String(r[0] || '').trim(), version: Number(r[1]) || 0,
      head: stCode_(r[2]), code: stCode_(r[3]), kind: String(r[4] || ''), name: String(r[5] || '').trim(), items: scItems_(r[11] || r[5]),
      qty: Number(r[6]) || 0, value: Number(r[7]) || 0, collect: Number(r[8]) || 0, min: Number(r[12]) || 0, by: String(r[9] || ''), atMs: cdMs_(r[10]) };
  });
}

function scItems_(v) { return String(v || '').split('\n').map(function (x) { return x.trim(); }).filter(String); }

/** One version (the latest if none is named), or null: { month, version, by, atMs, lines, overall: { code: { value, collect } } }. */
function scVersion_(rows, head, month, version) {
  var mine = rows.filter(function (r) { return r.head === head && r.month === month; });
  var v = version || mine.reduce(function (m, r) { return Math.max(m, r.version); }, 0);
  mine = mine.filter(function (r) { return r.version === v; });
  if (!v || !mine.length) return null;
  var out = { month: month, version: v, by: mine[0].by, atMs: mine[0].atMs, lines: [], overall: {} };
  mine.forEach(function (r) {
    if (r.kind !== 'Overall') out.lines.push({ code: r.code, name: r.name, items: r.items, qty: r.qty, value: r.value, min: r.min });
    else out.overall[r.code] = { value: r.value, collect: r.collect };
  });
  return out;
}
function scLinesOf_(c, code) { return c ? c.lines.filter(function (l) { return l.code === code; }) : []; }
function scTeamTotal_(c) {
  var t = { value: 0, collect: 0 };
  if (c) Object.keys(c.overall).forEach(function (k) { t.value += c.overall[k].value; t.collect += c.overall[k].collect; });
  return t.value || t.collect ? t : null;
}

/** One person's own part for a month (CRE page and My performance), or null. */
function scPersonal_(code, month, staffMap) {
  var head = stReportsTo_(staffMap)[code] || code;
  if (head === code && !stTeamOf_(code, staffMap).length) return null; // not in a team
  var c = scVersion_(scRead_(), head, month), lines = scLinesOf_(c, code), o = c && c.overall[code];
  if (!lines.length && !o) return null;
  return { month: month, headName: staffMap[head].name, isHead: head === code, value: o ? o.value : 0, collect: o ? o.collect : 0, lines: lines };
}

/** Money verified on these orders in [a, b). owned = { tracker id lower case: true }. */
function scCollected_(owned, a, b) {
  var log = SpreadsheetApp.openById(SHEET_ID).getSheetByName(ACTIVITY_LOG_SHEET_NAME), sum = 0;
  if (!log || log.getLastRow() < 2) return 0;
  log.getRange(2, 1, log.getLastRow() - 1, 7).getValues().forEach(function (r) {
    var ms = cdMs_(r[0]);
    if (ms >= a && ms < b && owned[String(r[5] || '').toLowerCase()]) sum += cdPaymentAmount_(String(r[4] || ''), String(r[6] || ''));
  });
  return sum;
}

/** The strip on the CRE page: this month's own target with progress, or { target: null }. team = show the Targets tab. */
function getMyTarget_() {
  var me = CURRENT_STAFF_, tz = Session.getScriptTimeZone(), staffMap = getStaffMap_(false), month = stThisMonth_();
  var t = me.role === 'CRE' ? scPersonal_(me.code, month, staffMap) : null;
  var rt = stReportsTo_(staffMap), team = me.role !== 'CRE' ? Object.keys(rt).length > 0 : !!rt[me.code] || stTeamOf_(me.code, staffMap).length > 0;
  if (!t) return { target: null, team: team }; // cheap for everyone without a target: the orders aren't read
  var a = cdDayStartMs_(month + '-01', tz), b = cdDayStartMs_(stMonthShift_(month, 1) + '-01', tz);
  var rows = opsReadOrders_().rows, owned = {};
  var sales = spSales_(rows, staffMap).filter(function (o) { return o.owner === me.code; });
  t.lines = spProgress_(t.lines, sales, a, b);
  t.doneValue = sales.reduce(function (s, o) { return s + (o.ms >= a && o.ms < b ? o.total : 0); }, 0);
  t.doneCollect = 0;
  if (t.collect) {
    rows.forEach(function (o) { if (resolveOwnerCode_(o.get('CRE Code'), o.get('CRE Name'), staffMap) === me.code) owned[String(o.get('Tracker ID')).toLowerCase()] = true; });
    t.doneCollect = scCollected_(owned, a, b);
  }
  t.daysLeft = Math.round((b - cdDayStartMs_(todayYmd_(), tz)) / 86400000); // today included
  return { target: t, team: team };
}

function scDirectors_(staffMap) {
  return opsStaffOfRole_(staffMap, 'Director').filter(function (s) { return /@/.test(s.email); });
}

/**
 * The head commits a month. form = { month, baseVersion,
 *   lines: [{ staffCode, category, qty, value, min }], overall: [{ staffCode, value, collect }] }
 * The whole commitment is sent each time; it becomes the next version.
 */
function commitSalesTargets_(form) {
  form = form || {};
  var me = CURRENT_STAFF_, month, saved, before, staffMap;
  stLocked_(function () {
    staffMap = getStaffMap_(true);
    month = stRequireEditable_(form.month);
    var codes = stTeamOf_(me.code, staffMap);
    if (!codes.length) throw new Error('Only the sales head can commit the targets.');
    codes = [me.code].concat(codes);
    before = scVersion_(scRead_(), me.code, month);
    if ((before ? before.version : 0) !== (Number(form.baseVersion) || 0)) throw new Error('This month was changed in another window. Refresh the page and try again.');
    function who(c) { c = stCode_(c); if (codes.indexOf(c) === -1) throw new Error('Someone in the list isn’t in your team any more. Refresh and try again.'); return c; }
    var cats = {}, seen = {}, lines = [], overall = [], inCat = {};
    scCategories_(me.code).forEach(function (c) { cats[spKey_(c.name)] = c; });
    if (before) before.lines.forEach(function (l) { cats[spKey_(l.name)] = { name: l.name, items: l.items }; }); // what's committed keeps its products
    (form.lines || []).forEach(function (l) {
      var code = who(l.staffCode), key = spKey_(l.category), cat = cats[key], name = cat && cat.name;
      if (!cat) throw new Error('One of the categories isn’t there any more. Refresh the page and try again.');
      var q = String(l.qty === null || l.qty === undefined ? '' : l.qty).replace(/[,\s]/g, '');
      if (q !== '' && (!/^\d+$/.test(q) || Number(q) > 100000)) throw new Error('Enter the number of ' + name + ' for ' + staffMap[code].name + ' as a whole number.');
      var v = stAmount_(l.value, 'order value of ' + name + ' for ' + staffMap[code].name);
      var mn = stAmount_(l.min, 'minimum of ' + name + ' for ' + staffMap[code].name), goal = Number(q) || v;
      if (!goal && !mn) return;
      if (!goal) throw new Error('Enter the target of ' + name + ' for ' + staffMap[code].name + ', or leave the minimum empty too.');
      if (Number(q) && mn && !/^\d+$/.test(String(l.min).replace(/[,\s]/g, ''))) throw new Error('Enter the minimum of ' + name + ' for ' + staffMap[code].name + ' as a whole number.');
      if (mn > goal) throw new Error('The minimum of ' + name + ' for ' + staffMap[code].name + ' is more than the target.');
      var k = code + '|' + key + '|' + (Number(q) ? 'q' : 'v');
      if (seen[k]) throw new Error(name + ' is in the list twice for ' + staffMap[code].name + '. Put both numbers together in one row.');
      seen[k] = true;
      cat.items.forEach(function (p) { // one sale must not count twice
        var pk = spKey_(p);
        if (inCat[pk] && inCat[pk] !== name) throw new Error(p + ' is in both ' + inCat[pk] + ' and ' + name + '. A product can count towards one category only.');
        inCat[pk] = name;
      });
      lines.push({ code: code, name: name, items: cat.items, qty: Number(q), value: Number(q) ? 0 : v, min: mn });
    });
    (form.overall || []).forEach(function (o) {
      var code = who(o.staffCode);
      var v = stAmount_(o.value, 'overall order value for ' + staffMap[code].name), c = stAmount_(o.collect, 'collection for ' + staffMap[code].name);
      if ((v || c) && !overall.some(function (x) { return x.code === code; })) overall.push({ code: code, value: v, collect: c });
    });
    if (!lines.length && !overall.length) throw new Error('Enter at least one number to commit.');
    if (lines.length > SC_MAX_LINES) throw new Error('That is too many categories. Remove some and try again.');
    if (before && scSame_(before, lines, overall)) throw new Error('Nothing has changed since the last commitment.');

    if (before) scNoReduction_(before, lines, overall, codes, staffMap);

    var version = before ? before.version + 1 : 1, now = new Date(), by = stWho_();
    var out = lines.map(function (l) { return [month, version, me.code, l.code, 'Category', l.name, l.qty || '', l.value || '', '', by, now, l.items.join('\n'), l.min || '']; })
      .concat(overall.map(function (o) { return [month, version, me.code, o.code, 'Overall', '', '', o.value || '', o.collect || '', by, now, '', '']; }));
    var sheet = stSheet_(SC_SHEET, SC_HEADERS), row = sheet.getLastRow() + 1;
    if (sheet.getMaxRows() < row + out.length - 1) sheet.insertRowsAfter(sheet.getMaxRows(), row + out.length - 1 - sheet.getMaxRows());
    sheet.getRange(1, 1, 1, SC_HEADERS.length).setValues([SC_HEADERS]); // the last columns were added later
    sheet.getRange(row, 1, out.length, 1).setNumberFormat('@'); // or Sheets turns 2027-01 into a date
    sheet.getRange(row, 1, out.length, SC_HEADERS.length).setValues(out);
    SpreadsheetApp.flush();
    saved = scVersion_(scRead_(), me.code, month);
  });
  // The commitment is saved by now; a mail problem must not look like a failed save.
  var mail = scMail_(saved, before, me, staffMap);
  return { month: month, version: saved.version, emailedTo: mail.names, mailError: mail.error };
}
/**
 * Throws if anything committed would go down. codes = the head and the current team.
 * The numbers of someone who has left the team have to be taken over by the others,
 * which the team total checks.
 */
function scNoReduction_(before, lines, overall, codes, staffMap) {
  function flat(ls, os) {
    var m = {};
    function add(key, label, money, code, n) {
      if (!n) return;
      if (!m[key]) m[key] = { label: label, money: money, by: {}, total: 0 };
      m[key].by[code] = (m[key].by[code] || 0) + n; m[key].total += n;
    }
    ls.forEach(function (l) { add(spKey_(l.name) + (l.qty ? '|q' : '|v'), l.name, !l.qty, l.code, l.qty || l.value); add(spKey_(l.name) + '|min', 'minimum of ' + l.name, !l.qty, l.code, l.min); });
    os.forEach(function (o) { add('|value', 'overall order value', true, o.code, o.value); add('|collect', 'money collected', true, o.code, o.collect); });
    return m;
  }
  var was = flat(before.lines, Object.keys(before.overall).map(function (c) { return { code: c, value: before.overall[c].value, collect: before.overall[c].collect }; }));
  var now = flat(lines, overall);
  Object.keys(was).forEach(function (k) {
    var w = was[k], n = now[k] || { by: {}, total: 0 };
    function show(x) { return (w.money ? '₹' : '') + Number(x).toLocaleString('en-IN'); }
    Object.keys(w.by).forEach(function (c) {
      if (codes.indexOf(c) !== -1 && (n.by[c] || 0) < w.by[c]) throw new Error('A committed number can’t be reduced. ' + staffMap[c].name + ', ' + w.label + ': at least ' + show(w.by[c]) + '.');
    });
    if (n.total < w.total) throw new Error('A committed number can’t be reduced. Team total, ' + w.label + ': at least ' + show(w.total) + '.');
  });
}
function scSame_(before, lines, overall) {
  function flat(ls, os) {
    return ls.map(function (l) { return [l.code, spKey_(l.name), l.qty, l.value, l.min].join('|'); })
      .concat(os.map(function (o) { return [o.code, o.value, o.collect].join('|'); })).sort().join('\n');
  }
  return flat(before.lines, Object.keys(before.overall).map(function (c) { return { code: c, value: before.overall[c].value, collect: before.overall[c].collect }; })) === flat(lines, overall);
}

/** The head: send the latest version of a month again. form = { month } */
function emailSalesCommitment_(form) {
  var me = CURRENT_STAFF_, month = stMonth_(form && form.month), staffMap = getStaffMap_(true), rows = scRead_();
  if (!stTeamOf_(me.code, staffMap).length) throw new Error('Only the sales head can send this.');
  var c = scVersion_(rows, me.code, month);
  if (!c) throw new Error('Nothing has been committed for this month yet.');
  var mail = scMail_(c, c.version > 1 ? scVersion_(rows, me.code, month, c.version - 1) : null, me, staffMap);
  if (mail.error) throw new Error(mail.error);
  return { month: month, version: c.version, emailedTo: mail.names };
}

// ---------------- PDF + email ----------------
var SC_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function scMonthName_(m) { return SC_MONTHS[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4); }

function scMail_(c, before, me, staffMap) {
  try {
    var to = scDirectors_(staffMap);
    if (!to.length) return { names: [], error: 'No director has an email address in the Staff tab, so nothing was sent.' };
    var title = 'Sales commitment ' + scMonthName_(c.month) + (c.version > 1 ? ' (revision ' + (c.version - 1) + ')' : '');
    var pdf = Utilities.newBlob(scHtml_(c, before, me, staffMap), 'text/html', title + '.html').getAs('application/pdf').setName(title + '.pdf');
    var opts = {
      to: to.map(function (s) { return s.email; }).join(','), subject: title + ' – ' + me.name,
      htmlBody: '<p><b>' + opsEsc_(me.name) + '</b> has ' + (c.version > 1 ? 'revised' : 'committed') + ' the sales numbers for <b>' + scMonthName_(c.month) + '</b>.</p>' +
        scHtml_(c, before, me, staffMap, true) +
        '<p>The attached PDF also lists the products in each category, and can be printed and signed.</p><p style="color:#888;font-size:11px;">Automatic message from the ICF Order Tracker.</p>',
      attachments: [pdf]
    };
    if (/@/.test(staffMap[me.code].email)) opts.cc = staffMap[me.code].email;
    MailApp.sendEmail(opts);
    return { names: to.map(function (s) { return s.name; }), error: '' };
  } catch (e) {
    Logger.log('sales commitment mail failed: ' + e);
    return { names: [], error: 'The email to the director could not be sent.' };
  }
}

/**
 * The printed page, or with brief the same numbers as tables for the email: four
 * columns at most so it fits a phone, the number before a revision under the new one.
 * Rs. and not the rupee sign: the PDF converter's fonts may lack it.
 */
function scHtml_(c, before, me, staffMap, brief) {
  var e = opsEsc_, tz = Session.getScriptTimeZone();
  var codes = [me.code].concat(stTeamOf_(me.code, staffMap));
  c.lines.map(function (l) { return l.code; }).concat(Object.keys(c.overall)).forEach(function (k) { if (codes.indexOf(k) === -1) codes.push(k); }); // left the team since
  function nameOf(k) { return staffMap[k] ? staffMap[k].name : k; }
  function rs(n) { return n ? 'Rs. ' + Math.round(n).toLocaleString('en-IN') : '–'; }
  var td = 'padding:6px 8px;border:1px solid #999;', num = td + 'text-align:right;', th = 'style="' + td + 'background:#eee;text-align:left;"', thn = 'style="' + num + 'background:#eee;"';
  function table(head, rows) { return '<table style="border-collapse:collapse;width:100%;margin:6px 0 16px;"><tr>' + head + '</tr>' + rows + '</table>'; }
  var people = codes.map(function (k) { return '<th ' + thn + '>' + e(nameOf(k)) + '</th>'; }).join('');
  var extra = before ? '<th ' + thn + '>Total before</th>' : '';

  // One row per category and person: what's committed now, and the target before a revision.
  function keyOf(l) { return spKey_(l.name) + (l.qty ? '|q|' : '|v|') + l.code; }
  function amt(l, n) { return !n ? '–' : l.qty ? Number(n).toLocaleString('en-IN') : rs(n); }
  var was = {}, seen = {};
  (before ? before.lines : []).forEach(function (l) { was[keyOf(l)] = l; });
  var list = c.lines.map(function (l) { seen[keyOf(l)] = true; return { l: l, now: l, was: was[keyOf(l)] }; });
  Object.keys(was).forEach(function (k) { if (!seen[k]) list.push({ l: was[k], now: null, was: was[k] }); }); // taken over by someone else
  var order = [];
  list.forEach(function (x) { var k = spKey_(x.l.name); if (order.indexOf(k) === -1) order.push(k); });
  list.sort(function (a, b) { return order.indexOf(spKey_(a.l.name)) - order.indexOf(spKey_(b.l.name)) || codes.indexOf(a.l.code) - codes.indexOf(b.l.code); });
  function sumOf(x, code, f) { return (x ? x.lines : []).reduce(function (t, l) { return t + (l.qty && (!code || l.code === code) ? l[f] : 0); }, 0); }
  var rows = list.map(function (x) {
    var l = x.l, one = l.items.length === 1 && spKey_(l.items[0]) === spKey_(l.name);
    return '<tr><td style="' + td + '">' + e(l.name) + (one ? '' : '<div style="font-size:10px;color:#444;">' + e(l.items.join(', ')) + '</div>') + '</td><td style="' + td + '">' + e(nameOf(l.code)) + '</td>' +
      '<td style="' + num + '">' + amt(l, x.now && x.now.min) + '</td><td style="' + num + 'font-weight:bold;">' + amt(l, x.now && (l.qty ? x.now.qty : x.now.value)) + '</td>' +
      (before ? '<td style="' + num + '">' + amt(l, x.was && x.was.min) + '</td><td style="' + num + '">' + amt(l, x.was && (l.qty ? x.was.qty : x.was.value)) + '</td>' : '') + '</tr>';
  }).join('');
  if (sumOf(c, '', 'qty')) {
    var tot = function (n) { return '<td style="' + num + 'font-weight:bold;">' + (n ? n.toLocaleString('en-IN') : '–') + '</td>'; };
    var line = function (label, code) { return '<tr><td colspan="2" style="' + td + 'font-weight:bold;">' + e(label) + '</td>' + tot(sumOf(c, code, 'min')) + tot(sumOf(c, code, 'qty')) + (before ? tot(sumOf(before, code, 'min')) + tot(sumOf(before, code, 'qty')) : '') + '</tr>'; };
    rows += codes.filter(function (k) { return sumOf(c, k, 'qty') || sumOf(before, k, 'qty'); }).map(function (k) { return line('Pieces, ' + nameOf(k), k); }).join('') + line('Total pieces', '');
  }

  if (brief) {
    var cell = function (now, was, bold) { // both already written out
      return '<td style="' + num + 'white-space:nowrap;">' + (bold ? '<b>' + now + '</b>' : now) + (before && now !== was ? '<div style="font-size:11px;color:#666;">' + (was === '–' ? 'new' : 'was ' + was) + '</div>' : '') + '</td>';
    };
    var pcs = function (n) { return n ? n.toLocaleString('en-IN') : '–'; };
    var head = function (labels) { return labels.map(function (l, i) { return '<th ' + (i > labels.length - 3 ? thn : th) + '>' + l + '</th>'; }).join(''); };
    var body = list.map(function (x) {
      var l = x.l, goal = l.qty ? 'qty' : 'value';
      return '<tr><td style="' + td + '">' + e(l.name) + '</td><td style="' + td + '">' + e(nameOf(l.code)) + '</td>' +
        cell(amt(l, x.now && x.now.min), amt(l, x.was && x.was.min)) + cell(amt(l, x.now && x.now[goal]), amt(l, x.was && x.was[goal]), true) + '</tr>';
    }).join('');
    if (sumOf(c, '', 'qty')) body += '<tr><td colspan="2" style="' + td + '"><b>Total pieces</b></td>' + cell(pcs(sumOf(c, '', 'min')), pcs(sumOf(before, '', 'min')), true) + cell(pcs(sumOf(c, '', 'qty')), pcs(sumOf(before, '', 'qty')), true) + '</tr>';
    var of = function (x, k, key) { return rs(x && x.overall[k] && x.overall[k][key]); }, tn = scTeamTotal_(c), tb = scTeamTotal_(before);
    var amounts = codes.filter(function (k) { return ['value', 'collect'].some(function (f) { return of(c, k, f) !== '–' || of(before, k, f) !== '–'; }); }).map(function (k) {
      return '<tr><td style="' + td + '">' + e(nameOf(k)) + '</td>' + cell(of(c, k, 'value'), of(before, k, 'value')) + cell(of(c, k, 'collect'), of(before, k, 'collect')) + '</tr>';
    }).join('');
    if (amounts) amounts += '<tr><td style="' + td + '"><b>Team total</b></td>' + cell(rs(tn && tn.value), rs(tb && tb.value), true) + cell(rs(tn && tn.collect), rs(tb && tb.collect), true) + '</tr>';
    return '<div style="max-width:560px;font-family:Arial,sans-serif;font-size:13px;">' + (body ? table(head(['Category', 'Sales person', 'Minimum', 'Target']), body) : '') +
      (amounts ? table(head(['Overall', 'Order value', 'Money collected']), amounts) : '') + '</div>';
  }

  function money(label, key) {
    var t = scTeamTotal_(c), b = scTeamTotal_(before);
    if (!(t && t[key]) && !(b && b[key])) return '';
    return '<tr><td style="' + td + '">' + label + '</td>' + codes.map(function (x) { return '<td style="' + num + '">' + rs(c.overall[x] && c.overall[x][key]) + '</td>'; }).join('') +
      '<td style="' + num + 'font-weight:bold;">' + rs(t && t[key]) + '</td>' + (before ? '<td style="' + num + '">' + rs(b && b[key]) + '</td>' : '') + '</tr>';
  }
  var overall = money('Order value', 'value') + money('Money collected', 'collect');
  return '<html><body style="font-family:Arial,sans-serif;font-size:12px;color:#000;">' +
    '<h2 style="margin:0;">INDIAN CENTRIFUGE ENGINEERING SOLUTIONS PVT LTD</h2>' +
    '<h3 style="margin:4px 0 10px;">SALES COMMITMENT &nbsp; ' + e(scMonthName_(c.month)) + (c.version > 1 ? ' &nbsp; (REVISION ' + (c.version - 1) + ')' : '') + '</h3>' +
    '<p style="margin:0 0 14px;">Committed by <b>' + e(me.name) + '</b> on ' + Utilities.formatDate(new Date(c.atMs), tz, 'dd-MMM-yyyy, hh:mm a') + '</p>' +
    (rows ? '<b>Product categories</b><div style="margin-top:2px;">Any mix of the products listed under a category counts towards its number.</div>' + table('<th ' + th + '>Category</th><th ' + th + '>Sales person</th><th ' + thn + '>Minimum</th><th ' + thn + '>Target</th>' + (before ? '<th ' + thn + '>Minimum before</th><th ' + thn + '>Target before</th>' : ''), rows) : '') +
    (overall ? '<b>Overall</b>' + table('<th ' + th + '></th>' + people + '<th ' + thn + '>Team total</th>' + extra, overall) : '') +
    '<b>Notes</b><div style="border:1px solid #999;height:110px;margin:6px 0 40px;"></div>' +
    '<table style="width:100%;"><tr><td>Sales head: ' + e(me.name) + ' ____________________</td><td style="text-align:right;">Director: ____________________</td></tr></table>' +
    '</body></html>';
}

function salesCommitApiMap_() {
  return {
    getMyTarget:           { fn: getMyTarget_,           roles: ['CRE'] },
    getTargetPage:         { fn: getTargetPage_,         roles: ['CRE'] }, // SalesTargets.js
    commitSalesTargets:    { fn: commitSalesTargets_,    roles: ['CRE'], log: 'Committed sales targets' },
    saveSalesCategories:   { fn: saveSalesCategories_,   roles: ['CRE'], log: 'Saved sales categories' }, // SalesCategories.js
    emailSalesCommitment:  { fn: emailSalesCommitment_,  roles: ['CRE'], log: 'Emailed sales commitment' }
  };
}
