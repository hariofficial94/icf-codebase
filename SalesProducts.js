/**
 * Product targets + sales comparison for the sales team (29 Dec 2026, Hari)
 * ========================================================================
 * CREs sell different products, so besides the overall target (SalesTeam.js)
 * the sales head can give each person, or themselves, a monthly target on a
 * single product: a number of orders, an order value, or both. Product targets
 * stand next to the overall target; they don't have to add up to it.
 *
 * TAB (created on first save): Sales Product Targets
 *   Month | Head Code | Staff Code | Product | Orders Target | Order Value Target | Set By | Set At
 *   A removed target keeps its row with both numbers at 0.
 *
 * VALUE PER PRODUCT: an order has one total, not a price per product. With one
 * product the whole total is that product's. With several, the total is shared
 * out by quantity x the product's usual unit price (the median over orders with
 * only that product), so the parts always add up to the real total.
 * An order counts once for each product on it.
 *
 * COMPARISON, for this week and for the month:
 *   prev   the same stretch of last week / last month (up to the same day and time)
 *   usual  the person's own average pace before this period, for as many days
 *   all    everything since their first order in the tracker
 * Cancelled orders are left out. Orders count for whoever owns them now.
 */
var SP_SHEET = 'Sales Product Targets';
var SP_HEADERS = ['Month', 'Head Code', 'Staff Code', 'Product', 'Orders Target', 'Order Value Target', 'Set By', 'Set At'];
var SP_MIN_HISTORY_DAYS = 14; // less than this is too little to call a usual pace

function spKey_(name) { return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase(); }

function spReadTargets_() {
  var tz = Session.getScriptTimeZone();
  return stRows_(SP_SHEET, SP_HEADERS.length).map(function (r, i) {
    return { row: i + 2, month: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM') : String(r[0] || '').trim(),
      head: stCode_(r[1]), code: stCode_(r[2]), product: String(r[3] || '').trim(), orders: Number(r[4]) || 0, value: Number(r[5]) || 0 };
  });
}
/** [{ product, orders, value }] set for one person in a month by this head. */
function spTargetsOf_(rows, head, code, month) {
  return rows.filter(function (r) { return r.month === month && r.head === head && r.code === code && (r.orders || r.value); })
    .map(function (r) { return { product: r.product, orders: r.orders, value: r.value }; });
}

/** { trackerId lower case: [{ key, name, qty }] }, one entry per product. */
function spLines_() {
  var out = {};
  getAllLineItems_().forEach(function (it) {
    var name = String(it.product || '').trim().replace(/\s+/g, ' '), id = String(it.trackerId).toLowerCase(), key = spKey_(name);
    if (!key) return;
    var list = out[id] = out[id] || [];
    var hit = list.filter(function (x) { return x.key === key; })[0];
    if (hit) hit.qty += it.quantity; else list.push({ key: key, name: name, qty: it.quantity });
  });
  return out;
}

/** Usual price of one unit, per product, from orders holding only that product. orders = [{ id, total }]. */
function spUnitPrices_(orders, lines) {
  var all = {}, out = {};
  orders.forEach(function (o) {
    var l = lines[o.id];
    if (l && l.length === 1 && l[0].qty > 0 && o.total > 0) (all[l[0].key] = all[l[0].key] || []).push(o.total / l[0].qty);
  });
  Object.keys(all).forEach(function (k) {
    var a = all[k].sort(function (x, y) { return x - y; }), m = a.length >> 1;
    out[k] = a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  });
  return out;
}

/** One order's products with their part of the total: [{ key, name, qty, value }]. */
function spSplit_(list, total, prices) {
  if (!list || !list.length) return [{ key: '', name: 'Product not recorded', qty: 0, value: total }];
  var known = list.filter(function (l) { return prices[l.key]; }).map(function (l) { return prices[l.key]; });
  var fallback = known.length ? known.reduce(function (a, b) { return a + b; }, 0) / known.length : 1;
  var w = list.map(function (l) { return (l.qty || 1) * (prices[l.key] || fallback); });
  var sum = w.reduce(function (a, b) { return a + b; }, 0);
  return list.map(function (l, i) { return { key: l.key, name: l.name, qty: l.qty, value: total * w[i] / sum }; });
}

/**
 * Every order that isn't cancelled, with its owner and its products' values.
 * rows = opsReadOrders_().rows; returns [{ owner, ms, total, parts }].
 */
function spSales_(rows, staffMap) {
  var lines = spLines_(), list = [];
  rows.forEach(function (o) {
    if (isCancelledStatus_(String(o.get('Status') || ''))) return;
    var ms = cdMs_(o.get('Date Logged'));
    if (ms) list.push({ id: String(o.get('Tracker ID')).toLowerCase(), ms: ms, total: Number(o.get('Total Order Value')) || 0,
      owner: resolveOwnerCode_(o.get('CRE Code'), o.get('CRE Name'), staffMap) });
  });
  var prices = spUnitPrices_(list, lines);
  list.forEach(function (o) { o.parts = spSplit_(lines[o.id], o.total, prices); });
  return list;
}

/** Targets with what's been done in [a, b). sales = this person's own rows of spSales_. */
function spProgress_(targets, sales, a, b) {
  return targets.map(function (t) {
    var key = spKey_(t.product), n = 0, v = 0;
    sales.forEach(function (o) {
      if (o.ms < a || o.ms >= b) return;
      o.parts.forEach(function (p) { if (p.key === key) { n++; v += p.value; } });
    });
    return { product: t.product, orders: t.orders, value: t.value, doneOrders: n, doneValue: Math.round(v) };
  });
}

/**
 * One person's comparison for a period running [a, b): b is now for a period still going.
 * prevA/prevB is the earlier stretch. Returns { total, products: [...] }, each with
 * cur / prev / usual / all = { orders, value }; usual is null when there's too little history.
 */
function spCompare_(sales, a, b, prevA, prevB, firstDayMs) {
  function blank(name) { return { name: name, cur: z(), prev: z(), before: z(), all: z() }; }
  function z() { return { orders: 0, value: 0 }; }
  function add(row, ms, value) {
    function hit(k) { row[k].orders++; row[k].value += value; }
    hit('all');
    if (ms >= a && ms < b) hit('cur');
    if (ms >= prevA && ms < prevB) hit('prev');
    if (ms < a) hit('before');
  }
  var total = blank('All products'), by = {};
  sales.forEach(function (o) {
    add(total, o.ms, o.total);
    o.parts.forEach(function (p) { add(by[p.key] = by[p.key] || blank(p.name), o.ms, p.value); });
  });
  var histDays = firstDayMs ? (a - firstDayMs) / 86400000 : 0;
  var factor = histDays >= SP_MIN_HISTORY_DAYS ? (b - a) / 86400000 / histDays : 0;
  function finish(r) {
    ['cur', 'prev', 'all'].forEach(function (k) { r[k].value = Math.round(r[k].value); });
    r.usual = factor ? { orders: Math.round(r.before.orders * factor * 10) / 10, value: Math.round(r.before.value * factor) } : null;
    delete r.before;
    return r;
  }
  return { total: finish(total), products: Object.keys(by).map(function (k) { return finish(by[k]); })
    .sort(function (x, y) { return y.cur.value - x.cur.value || y.all.value - x.all.value; }) };
}

/** Week and month comparisons for one person. month = 'yyyy-MM'; a month that hasn't started has none. */
function spPersonCompare_(sales, month, weekMs, nowMs, tz) {
  var D = 86400000, first = sales.reduce(function (m, o) { return Math.min(m, o.ms); }, Infinity);
  var firstDay = first === Infinity ? 0 : cdDayStartMs_(Utilities.formatDate(new Date(first), tz, 'yyyy-MM-dd'), tz);
  var mA = cdDayStartMs_(month + '-01', tz), mB = cdDayStartMs_(stMonthShift_(month, 1) + '-01', tz), pA = cdDayStartMs_(stMonthShift_(month, -1) + '-01', tz);
  var running = nowMs >= mA && nowMs < mB, end = running ? nowMs : mB;
  return {
    since: firstDay ? Utilities.formatDate(new Date(firstDay), tz, 'yyyy-MM-dd') : '',
    month: mA > nowMs ? null : spCompare_(sales, mA, end, pA, running ? Math.min(pA + (nowMs - mA), mA) : mA, firstDay),
    week: running ? spCompare_(sales, weekMs, nowMs, weekMs - 7 * D, nowMs - 7 * D, firstDay) : null
  };
}

/** One person's own product targets for this month, with progress (My performance). */
function spPersonalProducts_(code, month, staffMap, orderRows, a, b) {
  var head = stReportsTo_(staffMap)[code] || code;
  if (head === code && !stTeamOf_(code, staffMap).length) return []; // not in a team any more
  var targets = spTargetsOf_(spReadTargets_(), head, code, month);
  if (!targets.length) return [];
  return spProgress_(targets, spSales_(orderRows, staffMap).filter(function (o) { return o.owner === code; }), a, b);
}

/**
 * The head: form = { month, staffCode, items: [{ product, orders, value }] }.
 * The list replaces that person's product targets for the month.
 */
function setProductTargets_(form) {
  form = form || {};
  return stLocked_(function () {
    var me = CURRENT_STAFF_, staffMap = getStaffMap_(true), month = stRequireEditable_(form.month), code = stCode_(form.staffCode);
    var codes = stTeamOf_(me.code, staffMap);
    if (!codes.length) throw new Error('Only the sales head can set product targets.');
    if (code !== me.code && codes.indexOf(code) === -1) throw new Error('That person isn’t in your team any more. Refresh and try again.');
    var rows = spReadTargets_().filter(function (r) { return r.month === month && r.head === me.code && r.code === code; });
    var names = {}, want = {};
    getProductList_().forEach(function (p) { names[spKey_(p)] = String(p).trim(); });
    rows.forEach(function (r) { names[spKey_(r.product)] = names[spKey_(r.product)] || r.product; }); // a retired product may stay
    (form.items || []).forEach(function (it) {
      var key = spKey_(it.product);
      if (!names[key]) throw new Error('Choose a product from the list.');
      if (want[key]) throw new Error(names[key] + ' is in the list twice.');
      var n = String(it.orders === null || it.orders === undefined ? '' : it.orders).replace(/[,\s]/g, '');
      if (n !== '' && (!/^\d+$/.test(n) || Number(n) > 100000)) throw new Error('Enter the number of orders for ' + names[key] + ' as a whole number.');
      var v = stAmount_(it.value, 'order value target for ' + names[key]);
      if (!Number(n) && !v) throw new Error('Enter a number of orders or an order value for ' + names[key] + '.');
      want[key] = { product: names[key], orders: Number(n), value: v };
    });
    var sheet = stSheet_(SP_SHEET, SP_HEADERS), seen = {};
    function vals(w) { return [month, me.code, code, w.product, w.orders, w.value, stWho_(), new Date()]; }
    rows.forEach(function (r) {
      var key = spKey_(r.product), w = !seen[key] && want[key] || { product: r.product, orders: 0, value: 0 };
      seen[key] = true;
      if (w.orders === r.orders && w.value === r.value) return;
      sheet.getRange(r.row, 1).setNumberFormat('@');
      sheet.getRange(r.row, 1, 1, SP_HEADERS.length).setValues([vals(w)]);
    });
    Object.keys(want).forEach(function (k) { if (!seen[k]) appendRowText_(sheet, vals(want[k]), [1]); });
    return { month: month, staffName: staffMap[code].name, summary: Object.keys(want).map(function (k) {
      var w = want[k]; return w.product + ' ' + [w.orders ? w.orders + ' orders' : '', w.value ? 'Rs. ' + w.value : ''].filter(String).join(' / ');
    }).join('; ') || 'none' };
  });
}
