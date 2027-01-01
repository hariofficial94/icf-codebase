/**
 * Targets page (1 Jan 2027, Hari): target against achievement, with graphs
 * ========================================================================
 * The page is targets_page.html, a tab on the beta CRE page. The sales head sees
 * the whole team and each person. A CRE sees only their own figures.
 *
 * The targets are the head's commitment (SalesCommit.js). Figures follow the My
 * team rules: orders by Date Logged without cancelled ones, collections from the
 * Activity Log, product numbers in pieces.
 */

/** form = { month, headCode } -- headCode is for an Admin only. */
function getTargetPage_(form) {
  form = form || {};
  var me = CURRENT_STAFF_, tz = Session.getScriptTimeZone(), staffMap = getStaffMap_(false);
  var rt = stReportsTo_(staffMap), heads = [];
  Object.keys(rt).forEach(function (c) { if (heads.indexOf(rt[c]) === -1) heads.push(rt[c]); });
  var head = me.role === 'CRE' ? rt[me.code] || me.code : heads.indexOf(stCode_(form.headCode)) !== -1 ? stCode_(form.headCode) : heads[0];
  if (!head || heads.indexOf(head) === -1) throw new Error('You aren’t in a sales team yet. The admin sets this on the Admin page.');
  var seesAll = me.role !== 'CRE' || head === me.code;
  var codes = seesAll ? [head].concat(stTeamOf_(head, staffMap)) : [me.code];

  var month = stMonth_(form.month), all = scRead_(), commit = scVersion_(all, head, month), months = {};
  all.forEach(function (r) { if (r.head === head && (seesAll || r.code === me.code)) months[r.month] = true; });
  months[stThisMonth_()] = true; months[month] = true;

  var mA = cdDayStartMs_(month + '-01', tz), mB = cdDayStartMs_(stMonthShift_(month, 1) + '-01', tz);
  var days = Math.round((mB - mA) / 86400000), today = cdDayStartMs_(todayYmd_(), tz);
  function dayOf(ms) { return Math.min(days - 1, Math.floor((ms - mA) / 86400000)); }
  function zeros() { var z = []; for (var i = 0; i < days; i++) z.push(0); return z; }

  var P = {}, ownerOf = {}, rows = opsReadOrders_().rows;
  codes.forEach(function (c) {
    P[c] = { code: c, name: staffMap[c].name, isHead: c === head, goal: commit && commit.overall[c] || { value: 0, collect: 0 }, lines: [], extraPieces: 0,
      daily: { pieces: zeros(), pvalue: zeros(), value: zeros(), collect: zeros() } };
  });
  rows.forEach(function (o) { ownerOf[String(o.get('Tracker ID')).toLowerCase()] = resolveOwnerCode_(o.get('CRE Code'), o.get('CRE Name'), staffMap); });
  var sales = spSales_(rows, staffMap);
  codes.forEach(function (c) {
    var p = P[c], own = sales.filter(function (o) { return o.owner === c && o.ms >= mA && o.ms < mB; }), byQty = {}, byValue = {};
    p.lines = spProgress_(scLinesOf_(commit, c), own, mA, mB);
    p.lines.forEach(function (l) { l.sold.forEach(function (x) { (l.qty ? byQty : byValue)[spKey_(x.name)] = true; }); });
    own.forEach(function (o) {
      var d = dayOf(o.ms);
      p.daily.value[d] += o.total;
      o.parts.forEach(function (x) {
        if (byQty[x.key]) p.daily.pieces[d] += x.qty;
        if (byValue[x.key]) p.daily.pvalue[d] += x.value;
        if (!byQty[x.key] && !byValue[x.key]) p.extraPieces += x.qty;
      });
    });
  });
  var log = SpreadsheetApp.openById(SHEET_ID).getSheetByName(ACTIVITY_LOG_SHEET_NAME);
  if (log && log.getLastRow() >= 2) {
    log.getRange(2, 1, log.getLastRow() - 1, 7).getValues().forEach(function (r) {
      var ms = cdMs_(r[0]), p = ms >= mA && ms < mB && P[ownerOf[String(r[5] || '').toLowerCase()]];
      if (p) p.daily.collect[dayOf(ms)] += cdPaymentAmount_(String(r[4] || ''), String(r[6] || ''));
    });
  }
  return {
    month: month, months: Object.keys(months).sort(), head: { code: head, name: staffMap[head].name }, seesAll: seesAll,
    heads: me.role === 'CRE' ? [] : heads.map(function (h) { return { code: h, name: staffMap[h].name }; }),
    committed: !!commit, days: days,
    daysDone: today < mA ? 0 : today >= mB ? days : Math.round((today - mA) / 86400000), // full days behind us, today not counted
    current: today >= mA && today < mB, people: codes.map(function (c) { return P[c]; }),
    asOf: Utilities.formatDate(new Date(), tz, 'dd-MMM, hh:mm a')
  };
}
