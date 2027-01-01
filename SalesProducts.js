/**
 * What each CRE sells, product by product, and how it compares (29 Dec 2026, Hari)
 * ================================================================================
 * Used by the My team tab and by the progress against the monthly commitment
 * (SalesCommit.js).
 *
 * VALUE PER PRODUCT: an order has one total, not a price per product. With one
 * product the whole total is that product's. With several, the total is shared
 * out by quantity x the product's usual unit price (the median over orders with
 * only that product), so the parts always add up to the real total. Quantities
 * need no estimate.
 *
 * COMPARISON, for this week and for the month:
 *   prev   the same stretch of last week / last month (up to the same day and time)
 *   usual  the person's own average pace before this period, for as many days
 *   all    everything since their first order in the tracker
 * Cancelled orders are left out. Orders count for whoever owns them now.
 */
var SP_MIN_HISTORY_DAYS = 14; // less than this is too little to call a usual pace

function spKey_(name) { return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase(); }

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

/** Commitment lines (one per category) with what's been sold in [a, b), and which products. sales = this person's own rows of spSales_. */
function spProgress_(lines, sales, a, b) {
  return lines.map(function (t) {
    var q = 0, v = 0, by = {}, sold = t.items.map(function (n) { return by[spKey_(n)] = { name: n, qty: 0, value: 0 }; });
    sales.forEach(function (o) {
      if (o.ms >= a && o.ms < b) o.parts.forEach(function (p) { var x = by[p.key]; if (x) { q += p.qty; v += p.value; x.qty += p.qty; x.value += p.value; } });
    });
    sold.forEach(function (x) { x.value = Math.round(x.value); });
    return { name: t.name, sold: sold, min: t.min, qty: t.qty, value: t.value, doneQty: q, doneValue: Math.round(v) };
  });
}

/**
 * One person's comparison for a period running [a, b): b is now for a period still going.
 * prevA/prevB is the earlier stretch. Returns { total, products: [...] }, each with
 * cur / prev / usual / all = { orders, qty, value }; usual is null when there's too little history.
 */
function spCompare_(sales, a, b, prevA, prevB, firstDayMs) {
  function blank(name) { return { name: name, cur: z(), prev: z(), before: z(), all: z() }; }
  function z() { return { orders: 0, qty: 0, value: 0 }; }
  function add(row, ms, value, qty) {
    function hit(k) { row[k].orders++; row[k].qty += qty; row[k].value += value; }
    hit('all');
    if (ms >= a && ms < b) hit('cur');
    if (ms >= prevA && ms < prevB) hit('prev');
    if (ms < a) hit('before');
  }
  var total = blank('All products'), by = {};
  sales.forEach(function (o) {
    add(total, o.ms, o.total, o.parts.reduce(function (s, p) { return s + p.qty; }, 0));
    o.parts.forEach(function (p) { add(by[p.key] = by[p.key] || blank(p.name), o.ms, p.value, p.qty); });
  });
  var histDays = firstDayMs ? (a - firstDayMs) / 86400000 : 0;
  var factor = histDays >= SP_MIN_HISTORY_DAYS ? (b - a) / 86400000 / histDays : 0;
  function finish(r) {
    ['cur', 'prev', 'all'].forEach(function (k) { r[k].value = Math.round(r[k].value); });
    r.usual = factor ? { orders: Math.round(r.before.orders * factor * 10) / 10, qty: Math.round(r.before.qty * factor * 10) / 10, value: Math.round(r.before.value * factor) } : null;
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
