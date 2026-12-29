/**
 * MAINTENANCE MODE (29 Dec 2026)
 * ------------------------------
 * An Admin switches this on before new code goes live, so nobody is working
 * in the system while it changes.
 *
 *   off     normal.
 *   notice  a countdown shows on every open page; everything still works.
 *   on      callApi() refuses every action, from every page (also ones opened
 *           earlier), except for the Admin who started it and the test logins
 *           they chose. Other Admins are locked out too. The 10-minute alert
 *           job skips its run.
 *
 * "Safe to deploy": every action that can write leaves a marker (a script
 * property, busy_<uuid>) while it runs. Marker first, THEN the maintenance
 * check -- the other way round, a save could pass the check just before
 * maintenance starts and not be counted yet. Reads aren't marked (they are
 * most of the traffic, and script properties have a daily quota).
 *
 * Ending maintenance moves "maint_rev" on by one. Each page is served with the
 * number that was current when it opened and sends it with every action; an
 * older number is refused and the page asks for a reload, so an old screen
 * never saves through new code. Page side: maintenance.html (rides along with 'auth').
 *
 * Way out if the Admin page itself is broken: ICF Admin menu > End maintenance.
 * Not covered: typing straight into the spreadsheet, and the other ICF Admin
 * menu items.
 */
var MAINT_PROP = 'maint_state';       // JSON { startsAt, by, byName, testCodes } while notice/on; absent = off
var MAINT_REV_PROP = 'maint_rev';
var MAINT_BUSY_PREFIX = 'busy_';
var MAINT_BUSY_MAX_MS = 7 * 60000;    // Apps Script stops any run at 6 min, so an older marker is a crashed run
var MAINT_SETTLE_MS = 15000;          // wait this long after the start before saying it's safe
var MAINT_NOTICE_CHOICES = [0, 2, 5, 10, 15];
var MAINT_ACTIONS = { getMaintenance: true, startMaintenance: true, endMaintenance: true };

/** { phase: 'off'|'notice'|'on', startsAt, by, byName, testCodes } */
function maintState_() {
  var raw = PropertiesService.getScriptProperties().getProperty(MAINT_PROP);
  if (!raw) return { phase: 'off' };
  var s = JSON.parse(raw);
  s.phase = Date.now() >= s.startsAt ? 'on' : 'notice';
  return s;
}

function maintRev_() { return Number(PropertiesService.getScriptProperties().getProperty(MAINT_REV_PROP) || 0); }

function maintAllowed_(state, code) {
  return state.phase !== 'on' || (!!code && (state.by === code || (state.testCodes || []).indexOf(code) !== -1));
}

/** Throws MAINTENANCE: ... if this staff code is locked out right now. */
function maintAssertOpen_(code) {
  if (!maintAllowed_(maintState_(), code)) {
    throw new Error('MAINTENANCE: The system is under maintenance, so nothing was done. Please try again when it is back.');
  }
}

/** Throws STALE: ... if the calling page was opened before the last maintenance ended. Pages from before this feature send no number. */
function maintAssertFresh_(pageRev) {
  if (pageRev !== undefined && pageRev !== null && pageRev !== maintRev_()) {
    throw new Error('STALE: The system was updated. Reload this page before you carry on – nothing was done.');
  }
}

/** Called by callApi before an action runs. Returns the marker to hand to maintLeave_ ('' for reads). */
function maintEnter_(staff, fnName, pageRev) {
  if (MAINT_ACTIONS[fnName]) {
    // The lock-out covers these too: another Admin can't end a deploy half way through.
    maintAssertOpen_(staff.code);
    return '';
  }
  var key = /^(get|lookup|find)/.test(fnName) ? '' : maintMark_(fnName, staff.code);
  try { maintAssertOpen_(staff.code); maintAssertFresh_(pageRev); } catch (e) { maintLeave_(key); throw e; }
  return key;
}

function maintMark_(name, code) {
  var key = MAINT_BUSY_PREFIX + Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty(key, JSON.stringify({ name: name, code: code, at: Date.now() }));
  return key;
}

function maintLeave_(key) {
  if (!key) return;
  // The action itself is done; a marker that can't be removed ages out by itself.
  try { PropertiesService.getScriptProperties().deleteProperty(key); } catch (e) { Logger.log('maintLeave_ failed: ' + e); }
}

/** Actions running right now: [{ name, code, seconds }]. Clears markers left by crashed runs. */
function maintBusy_() {
  var props = PropertiesService.getScriptProperties(), all = props.getProperties(), now = Date.now(), out = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(MAINT_BUSY_PREFIX) !== 0) return;
    var m = JSON.parse(all[k]);
    if (now - m.at > MAINT_BUSY_MAX_MS) { props.deleteProperty(k); return; }
    out.push({ name: m.name, code: m.code, seconds: Math.round((now - m.at) / 1000) });
  });
  return out;
}

// ---------------- Pages ----------------

/**
 * Asked by every open page about once a minute (maintenance.html). Works
 * without signing in, and deliberately does not extend the session.
 */
function maintStatus(token) {
  var s = maintState_(), code = '';
  if (token && s.phase === 'on') {
    var raw = CacheService.getScriptCache().get('sess_' + token);
    if (raw) {
      var sess = JSON.parse(raw);
      if (sess.epoch === sessionEpoch_()) code = sess.code;
    }
  }
  return { phase: s.phase, startsInMs: s.phase === 'notice' ? s.startsAt - Date.now() : 0, rev: maintRev_(), allowed: maintAllowed_(s, code) };
}

var MAINT_PAGE_QUERY_ = ''; // set by doGet: this page's own ?page=...&req=..., for the Reload link

/** Appended to 'auth' by include(): the state when the page was opened, then the page code. */
function maintPageHtml_() {
  var info = maintStatus('');
  info.url = appUrl_() + MAINT_PAGE_QUERY_;
  return '<script>window.ICF_MAINT = ' + JSON.stringify(info).replace(/</g, '\\u003c') + ';</script>' +
    HtmlService.createHtmlOutputFromFile('maintenance').getContent();
}

// ---------------- Admin page ----------------

function getMaintenance_() {
  var s = maintState_(), now = Date.now(), map = getStaffMap_(false);
  var busy = s.phase === 'off' ? [] : maintBusy_();
  return {
    phase: s.phase,
    startsInMs: s.phase === 'notice' ? s.startsAt - now : 0,
    onForMs: s.phase === 'on' ? now - s.startsAt : 0,
    byName: s.byName || '',
    testNames: (s.testCodes || []).map(function (c) { return (map[c] ? map[c].name : c) + ' (' + c + ')'; }),
    busy: busy.map(function (b) { b.who = map[b.code] ? map[b.code].name : b.code; return b; }),
    safe: s.phase === 'on' && !busy.length && now - s.startsAt >= MAINT_SETTLE_MS,
    choices: MAINT_NOTICE_CHOICES,
    staff: Object.keys(map).filter(function (c) { return map[c].active && c !== CURRENT_STAFF_.code; })
      .map(function (c) { return { code: c, name: map[c].name, role: map[c].role }; })
  };
}

/** form = { minutes, testCodes: [] } */
function startMaintenance_(form) {
  form = form || {};
  var minutes = Number(form.minutes);
  if (MAINT_NOTICE_CHOICES.indexOf(minutes) === -1) throw new Error('Choose how much warning to give.');
  var now = maintState_();
  if (now.phase !== 'off') throw new Error('Maintenance was already started by ' + now.byName + '.');
  var map = getStaffMap_(true);
  var codes = (form.testCodes || []).map(function (c) { return String(c).trim().toUpperCase(); });
  codes.forEach(function (c) { if (!map[c] || !map[c].active) throw new Error('Test login ' + c + ' is not an active staff code.'); });
  PropertiesService.getScriptProperties().setProperty(MAINT_PROP, JSON.stringify({
    startsAt: Date.now() + minutes * 60000, by: CURRENT_STAFF_.code, byName: CURRENT_STAFF_.name, testCodes: codes
  }));
  return getMaintenance_();
}

function endMaintenance_() {
  maintEnd_();
  return getMaintenance_();
}

/** Cancelling during the notice asks nobody to reload: nothing was deployed. */
function maintEnd_() {
  var props = PropertiesService.getScriptProperties(), was = maintState_().phase;
  if (was === 'on') props.setProperty(MAINT_REV_PROP, String(maintRev_() + 1)); // before opening up, so no old page slips a save in
  props.deleteProperty(MAINT_PROP);
  return was;
}

/** ICF Admin menu. getUi() only exists inside the spreadsheet, so a web page can't call this. */
function endMaintenanceFromMenu() {
  var ui = SpreadsheetApp.getUi();
  var s = maintState_();
  if (s.phase === 'off') { ui.alert('End maintenance', 'Maintenance is not on.', ui.ButtonSet.OK); return; }
  if (ui.alert('End maintenance?', 'Started by ' + s.byName + '. All staff will be able to use the system again.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  maintEnd_();
  logActivity_({ code: 'SHEET', name: 'ICF Admin menu', role: '' }, 'Ended maintenance', '', '');
  ui.alert('End maintenance', 'Maintenance is off. Staff can carry on after reloading.', ui.ButtonSet.OK);
}

/** Merged into apiMap_(). roles [] = Admin only. */
function maintenanceApiMap_() {
  return {
    getMaintenance:   { fn: getMaintenance_,   roles: [] },
    startMaintenance: { fn: startMaintenance_, roles: [], log: 'Started maintenance' },
    endMaintenance:   { fn: endMaintenance_,   roles: [], log: 'Ended maintenance' }
  };
}
