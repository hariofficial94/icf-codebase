/**
 * LOAD TIMES (29 Dec 2026)
 * ------------------------
 * How long each page took to open, as the person saw it. The loading screen
 * (loading.html) sends one line per sign-in or page reopen, after the page is
 * up, so nobody waits for it. Kept in the "Load Times" tab, which is created on
 * first use. No names: only the role. Stops at LOAD_TIMES_MAX_ROWS; delete old
 * rows (or the whole tab) to carry on measuring.
 */
var LOAD_TIMES_SHEET_NAME = 'Load Times';
var LOAD_TIMES_HEADERS = ['When', 'Role', 'Page', 'How', 'Device', 'Sign-in (s)', 'Page opened (s)', 'Everything loaded (s)', 'Requests', 'Each request (s), slowest first'];
var LOAD_TIMES_MAX_ROWS = 5000;

/** form = { page, how, phone, signInMs, openMs, allMs, calls: { name: { ms, failed } } } */
function logLoadTimes_(form) {
  form = form || {};
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sheet = ss.getSheetByName(LOAD_TIMES_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(LOAD_TIMES_SHEET_NAME, ss.getNumSheets()); // last, so no other tab moves
    sheet.getRange(1, 1, 1, LOAD_TIMES_HEADERS.length).setValues([LOAD_TIMES_HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  if (sheet.getLastRow() > LOAD_TIMES_MAX_ROWS) return { saved: false };
  var secs = function (ms) { var n = Number(ms); return isFinite(n) && n >= 0 ? Math.round(n / 100) / 10 : ''; };
  // Everything here comes from the browser: only known pages, plain names and numbers are written.
  var calls = form.calls || {};
  var names = Object.keys(calls).filter(function (n) { return /^\w{1,60}$/.test(n); }).slice(0, 40);
  var time = function (n) { return calls[n].ms === null ? Infinity : Number(calls[n].ms) || 0; };
  names.sort(function (a, b) { return time(b) - time(a); });
  sheet.appendRow([
    new Date(), CURRENT_STAFF_.role, PAGE_ROLES[form.page] ? form.page : 'other', form.how === 'Reopened' ? 'Reopened' : 'Signed in',
    form.phone ? 'Phone' : 'Computer', secs(form.signInMs), secs(form.openMs), secs(form.allMs), names.length,
    names.map(function (n) { return n + ' ' + (calls[n].ms === null ? 'not finished' : secs(calls[n].ms)) + (calls[n].failed ? ' (failed)' : ''); }).join(', ')
  ]);
  return { saved: true };
}

/** Merged into apiMap_(). Everyone who can sign in. */
function loadTimesApiMap_() {
  return { logLoadTimes: { fn: logLoadTimes_, roles: ROLES } };
}
