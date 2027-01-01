/**
 * CUSTOMER ACCOUNTS (Dec 2026) -- step 1: one account per company, view only
 * ------------------------------------------------------------------------
 * WHY: every order carries its customer as typed text, so what one company
 * owes across its orders can't be seen in one place. This adds an account per
 * company and shows its orders, its dues from before this system, and the total.
 *
 * AGREED RULES (HK, 29 Dec 2026)
 *   - One account per company (per GSTIN), not per branch.
 *   - Unpaid bills from before the tracker are opening balances ("Older Dues").
 *   - An overdue account is only ever a warning; it never stops an order.
 *
 * THIS FILE READS ONLY. The one function that writes is setupCustomerAccounts(),
 * run by hand, which creates the three empty tabs. No page can change an
 * account, and nothing here writes to the Tracker tab: an order's own balance
 * stays the figure every other screen uses.
 *
 * TABS
 *   Customer Accounts     one row per company
 *   Customer Order Links  Tracker ID -> Account No.
 *   Older Dues            one row per older bill ("They owe us") or money ICF
 *                         holds for the customer ("We owe them")
 *
 * An order not in Customer Order Links is listed as "without an account", with
 * a suggestion where the phone or name matches. A suggestion is never applied.
 */
var CA_ACCOUNTS_TAB = 'Customer Accounts';
var CA_LINKS_TAB = 'Customer Order Links';
var CA_DUES_TAB = 'Older Dues';
var CA_ACCOUNT_HEADERS = ['Account No.', 'Account Name', 'GSTIN', 'Phone', 'Notes'];
var CA_LINK_HEADERS = ['Tracker ID', 'Account No.'];
var CA_DUES_HEADERS = ['Account No.', 'Bill No.', 'Bill Date', 'Who Owes', 'Amount', 'Already Paid Or Used', 'Site / Branch', 'Checked By', 'Note'];
var CA_WE_OWE = 'We owe them';

/** Creates the three tabs if they aren't there. Run once from the editor; safe to run again. */
function setupCustomerAccounts() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  [[CA_ACCOUNTS_TAB, CA_ACCOUNT_HEADERS, [3, 4]], [CA_LINKS_TAB, CA_LINK_HEADERS, [1]], [CA_DUES_TAB, CA_DUES_HEADERS, [2]]].forEach(function (t) {
    if (ss.getSheetByName(t[0])) return;
    var sheet = ss.insertSheet(t[0]);
    sheet.getRange(1, 1, 1, t[1].length).setValues([t[1]]).setFontWeight('bold');
    t[2].forEach(function (c) { sheet.getRange(2, c, sheet.getMaxRows() - 1, 1).setNumberFormat('@'); }); // keep every digit
    sheet.setFrozenRows(1);
  });
}

/** Rows of a tab as objects by header. null when the tab doesn't exist. */
function caRows_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) return null;
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var vals = sheet.getRange(1, 1, last, sheet.getLastColumn()).getValues();
  var head = vals[0].map(function (h) { return String(h).trim(); });
  return vals.slice(1).map(function (v) {
    var o = {};
    head.forEach(function (h, i) { o[h] = v[i]; });
    return o;
  });
}

function caKey_(v) { return String(v == null ? '' : v).trim().toLowerCase(); }
function caRound_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function caPhones_(v) {
  return String(v || '').split(/[,;\/|]/).map(function (p) { p = p.replace(/\D/g, ''); return p.length >= 10 ? p.slice(-10) : ''; }).filter(Boolean);
}
/** Name without Pvt / Ltd / punctuation, for matching only. */
function caNameKey_(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(function (w) {
    return w && ['m', 's', 'ms', 'mr', 'mrs', 'dr', 'pvt', 'private', 'ltd', 'limited', 'llp', 'the', 'co', 'company'].indexOf(w) === -1;
  }).join('');
}

/** Every order that counts towards a customer: not cancelled, not Flipkart. */
function caOrders_() {
  var sheet = getSheet();
  var last = getLastOrderRow_(sheet);
  if (last < 2) return [];
  var vals = sheet.getRange(2, 1, last - 1, HEADERS.length).getValues();
  var ix = function (h) { return HEADERS.indexOf(h); };
  var c = { id: ix('Tracker ID'), date: ix('Date Logged'), name: ix('Institution / Customer'), phone: ix('Customer Phone Number'), cre: ix('CRE Name'),
            total: ix('Total Order Value'), adv: ix('Advance Received'), status: ix('Status'), ds: ix('Delivery Status'), utr: ix('Bank Reference / UTR'),
            terms: ix('Payment Terms Type'), type: ix('Order Type'), dist: ix('District'), out: ix('Dispatch Timestamp') };
  var ms = function (v) { return v instanceof Date && !isNaN(v.getTime()) ? v.getTime() : 0; };
  var now = Date.now(), out = [];
  vals.forEach(function (v) {
    var id = String(v[c.id] || '').trim();
    if (!id || isCancelledStatus_(v[c.status]) || normalizeOrderType_(v[c.type]) === ORDER_TYPE_FLIPKART) return;
    var sent = isDispatchedStatus_(v[c.status]) ? ms(v[c.out]) : 0;
    out.push({
      trackerId: id, dateMs: ms(v[c.date]), date: ms(v[c.date]) ? dashDateText_(v[c.date]) : '', customer: String(v[c.name] || ''), phone: String(v[c.phone] || ''),
      cre: String(v[c.cre] || ''), total: caRound_(v[c.total]), received: caRound_(v[c.adv]), balance: computeBalanceDue(v[c.total], v[c.adv]),
      status: String(v[c.status] || ''), deliveryStatus: String(v[c.ds] || ''), utr: String(v[c.utr] || ''), terms: String(v[c.terms] || 'End Customer'),
      district: String(v[c.dist] || ''), unverified: String(v[c.status]) === 'Logged',
      daysSinceDispatch: sent ? Math.max(0, Math.floor((now - sent) / 86400000)) : null
    });
  });
  return out;
}
function dashDateText_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd-MMM-yyyy'); }

/** Accounts, orders and older dues joined up. Both page calls use this, so their totals always agree. */
function caBook_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var rows = caRows_(ss, CA_ACCOUNTS_TAB);
  if (rows === null) return { ready: false };
  var byNo = {}, accounts = [];
  rows.forEach(function (r) {
    var no = String(r['Account No.'] || '').trim();
    if (!no || byNo[caKey_(no)]) return;
    var a = { accountNo: no, name: String(r['Account Name'] || ''), gstin: String(r['GSTIN'] || ''), phone: String(r['Phone'] || ''), notes: String(r['Notes'] || ''), orders: [], dues: [] };
    byNo[caKey_(no)] = a;
    accounts.push(a);
  });
  var linkOf = {};
  (caRows_(ss, CA_LINKS_TAB) || []).forEach(function (r) { if (caKey_(r['Tracker ID'])) linkOf[caKey_(r['Tracker ID'])] = caKey_(r['Account No.']); });

  var unlinked = [];
  caOrders_().forEach(function (o) {
    var a = byNo[linkOf[caKey_(o.trackerId)]];
    if (a) a.orders.push(o); else unlinked.push(o);
  });

  var strayDues = 0;
  (caRows_(ss, CA_DUES_TAB) || []).forEach(function (r) {
    var amount = Number(r['Amount']) || 0;
    if (!(amount > 0)) return;
    var a = byNo[caKey_(r['Account No.'])];
    if (!a) { strayDues++; return; }
    var weOwe = caKey_(r['Who Owes']) === CA_WE_OWE.toLowerCase();
    var d = r['Bill Date'];
    a.dues.push({ billNo: String(r['Bill No.'] || ''), dateMs: d instanceof Date ? d.getTime() : 0, date: d instanceof Date ? dashDateText_(d) : String(d || ''),
      weOwe: weOwe, amount: caRound_(amount), paid: caRound_(r['Already Paid Or Used']), left: Math.max(0, caRound_(amount - (Number(r['Already Paid Or Used']) || 0))),
      site: String(r['Site / Branch'] || ''), note: String(r['Note'] || '') });
  });

  accounts.forEach(function (a) {
    var sum = function (list, f) { return caRound_(list.reduce(function (s, x) { return s + f(x); }, 0)); };
    a.ordersDue = sum(a.orders, function (o) { return o.balance; });
    a.olderDue = sum(a.dues, function (d) { return d.weOwe ? 0 : d.left; });
    a.credit = sum(a.dues, function (d) { return d.weOwe ? d.left : 0; });
    a.totalDue = caRound_(a.ordersDue + a.olderDue - a.credit); // below zero = ICF holds the customer's money
    a.unpaidBills = a.orders.filter(function (o) { return o.balance > 0; }).length + a.dues.filter(function (d) { return !d.weOwe && d.left > 0; }).length;
  });
  return { ready: true, accounts: accounts, byNo: byNo, unlinked: unlinked, strayDues: strayDues };
}

/** The list: every account with its totals, plus the orders that have no account yet. */
function getCustomerAccounts_() {
  var b = caBook_();
  if (!b.ready) return { ready: false };
  var byPhone = {}, byName = {};
  var add = function (map, k, a) { if (k) { (map[k] = map[k] || []); if (map[k].indexOf(a) === -1) map[k].push(a); } };
  b.accounts.forEach(function (a) {
    caPhones_(a.phone).forEach(function (p) { add(byPhone, p, a); });
    add(byName, caNameKey_(a.name), a);
    a.orders.forEach(function (o) { caPhones_(o.phone).forEach(function (p) { add(byPhone, p, a); }); add(byName, caNameKey_(o.customer), a); });
  });
  var list = b.accounts.map(function (a) {
    return { accountNo: a.accountNo, name: a.name, gstin: a.gstin, phone: a.phone, orders: a.orders.length, unpaidBills: a.unpaidBills,
             ordersDue: a.ordersDue, olderDue: a.olderDue, credit: a.credit, totalDue: a.totalDue,
             // searchable by any quotation number or spelling on its orders
             search: [a.accountNo, a.name, a.gstin, a.phone].concat(a.orders.map(function (o) { return o.trackerId + ' ' + o.customer + ' ' + o.phone; }),
               a.dues.map(function (d) { return d.billNo; })).join(' ').toLowerCase() };
  }).sort(function (x, y) { return y.totalDue - x.totalDue || (x.name < y.name ? -1 : 1); });
  var unlinked = b.unlinked.map(function (o) {
    // Name first: one phone can belong to a contractor who orders for several companies.
    var hit = byName[caNameKey_(o.customer)], why = 'same name';
    if (!hit) { hit = caPhones_(o.phone).map(function (p) { return byPhone[p]; }).filter(Boolean)[0]; why = 'same phone'; }
    var one = hit && hit.length === 1 ? hit[0] : null;
    return { trackerId: o.trackerId, date: o.date, dateMs: o.dateMs, customer: o.customer, cre: o.cre, balance: o.balance,
             suggested: one ? { accountNo: one.accountNo, name: one.name, why: why } : null };
  }).sort(function (x, y) { return y.dateMs - x.dateMs; });
  var sum = function (l, k) { return caRound_(l.reduce(function (s, x) { return s + x[k]; }, 0)); };
  return { ready: true, accounts: list, unlinked: unlinked, strayDues: b.strayDues,
    totals: { due: caRound_(sum(list, 'ordersDue') + sum(list, 'olderDue')), credit: sum(list, 'credit'), owing: list.filter(function (a) { return a.totalDue > 0; }).length,
              unlinkedDue: sum(unlinked, 'balance') } };
}

/** One account in full. Unpaid bills come oldest first -- the order a lump payment will be split in. */
function getCustomerAccount_(accountNo) {
  var b = caBook_();
  if (!b.ready) throw new Error('Customer accounts aren’t set up yet.');
  var a = b.byNo[caKey_(accountNo)];
  if (!a) throw new Error('Account ' + accountNo + ' not found.');
  a.orders.sort(function (x, y) { return x.dateMs - y.dateMs; });
  a.dues.sort(function (x, y) { return x.dateMs - y.dateMs; });
  return a;
}

function customersApiMap_() {
  var WHO = ['Accounts', 'Director']; // Admin is always allowed (callApi)
  return {
    getCustomerAccounts: { fn: getCustomerAccounts_, roles: WHO },
    getCustomerAccount:  { fn: getCustomerAccount_,  roles: WHO }
  };
}
