/**
 * Sport Tracker - Google Apps Script backend v3
 *
 * Every request needs the passcode. It is kept in the script properties, never in this file.
 * Set up once with einrichten(), see README.md.
 *
 * Tabs: "Aktivitäten" and "Ziele" (2026) as before; "Jahresziele", "Triathlon" and "Vorjahre" are created when needed.
 */
var PASSCODE_PROPERTY = 'PASSCODE';
var PASSCODE_MIN_LENGTH = 16;
var LEGACY_GOALS_YEAR = 2026; // the "Ziele" tab has no year column, its rows always mean 2026

var ACTIVITIES_TAB = { name: 'Aktivitäten', header: ['Datum', 'Wer', 'Sportart', 'km', 'Pace', 'Beste Pace', 'Beschreibung'] };
var LEGACY_GOALS_TAB = { name: 'Ziele', header: ['Wer', 'Kategorie', 'Ziel'] };
var GOALS_TAB = { name: 'Jahresziele', header: ['jahr', 'wer', 'kategorie', 'ziel'] };
var PAST_YEARS_TAB = { name: 'Vorjahre', header: ['jahr', 'wer', 'km', 'pace', 'bestePace'] };
var TRIATHLON_TAB = {
  name: 'Triathlon',
  header: ['id', 'datum', 'wer', 'art', 'name',
    'swimKm', 'swimSec', 't1Sec', 'bikeKm', 'bikeSec', 't2Sec', 'runKm', 'runSec']
};
var TRIATHLON_TEXT_COLUMNS = 5; // id to name; the rest are numbers

// Results from before the activity log, added to "Vorjahre" by einrichten().
// Keep this empty in the public repository: { jahr: 2025, wer: 'Basti', km: 100, pace: '5:00', bestePace: '4:30' }
var PAST_YEARS_TO_ADD = [];

// Each write has a check, which returns a message or null, and a run, which may return an error message too.
var WRITES = {
  addActivity: { check: checkActivity_, run: addActivity_ },
  updateActivity: { check: checkActivityChange_, run: updateActivity_ },
  deleteActivity: { check: checkExpected_, run: deleteActivity_ },
  setGoals: { check: checkGoals_, run: saveGoals_ },
  saveTriathlon: { check: checkTriathlon_, run: saveTriathlon_ },
  deleteTriathlon: { check: checkTriathlonId_, run: deleteTriathlon_ }
};

// ---- SETUP: run once from the editor. Running it again changes nothing. ----
function einrichten() {
  var properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty(PASSCODE_PROPERTY)) {
    properties.setProperty(PASSCODE_PROPERTY, Utilities.getUuid().replace(/-/g, '').slice(0, 20).match(/.{5}/g).join('-'));
  }
  var sheet = openTab_(PAST_YEARS_TAB), stored = readPastYears_(sheet);
  PAST_YEARS_TO_ADD.forEach(function (p) {
    if (stored.some(function (s) { return s.jahr === p.jahr && s.wer === p.wer; })) return;
    var row = sheet.getLastRow() + 1;
    sheet.getRange(row, 4, 1, 2).setNumberFormat('@');
    writeRow_(sheet, row, [p.jahr, p.wer, p.km, p.pace, p.bestePace]);
  });
  Logger.log('Euer Passcode: ' + properties.getProperty(PASSCODE_PROPERTY));
}

// ---- REQUESTS ----
// The passcode must not travel in an address, so reading works through doPost as well.
function doGet() {
  return jsonResponse_({ error: 'Bitte die Seite neu laden' });
}

function doPost(e) {
  var data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return jsonResponse_({ error: 'Ungültige Anfrage' }); }
  if (!data || typeof data !== 'object') return jsonResponse_({ error: 'Ungültige Anfrage' });

  var passcode = PropertiesService.getScriptProperties().getProperty(PASSCODE_PROPERTY);
  if (!passcode || passcode.length < PASSCODE_MIN_LENGTH) return jsonResponse_({ error: 'Im Script ist noch kein Passcode eingerichtet' });
  if (data.passcode !== passcode) return jsonResponse_({ error: 'Passcode falsch', code: 'auth' });

  if (data.action === 'getAll') return jsonResponse_(readAll_());
  if (!Object.prototype.hasOwnProperty.call(WRITES, data.action)) return jsonResponse_({ error: 'Unknown action' });
  return jsonResponse_(write_(WRITES[data.action], data));
}

function write_(action, data) {
  var problem = action.check(data);
  if (problem) return { error: problem };
  // One writer at a time: row numbers must not shift between checking and writing.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { error: 'Gerade speichert jemand anderes, bitte erneut versuchen' };
  try {
    problem = action.run(data);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return problem ? { error: problem } : { success: true };
}

function readAll_() {
  return {
    activities: readActivities_(findTab_(ACTIVITIES_TAB)),
    goals: readLegacyGoals_(findTab_(LEGACY_GOALS_TAB)),
    yearGoals: readGoals_(findTab_(GOALS_TAB)),
    triathlons: readTriathlons_(findTab_(TRIATHLON_TAB)),
    history: readPastYears_(findTab_(PAST_YEARS_TAB))
  };
}

// ---- ACTIVITIES ----
function readActivities_(sheet) {
  return tabRows_(sheet).map(activityFromRow_).filter(function (a) { return a.datum || a.wer; });
}

function activityFromRow_(r, index) {
  return {
    row: index + 2, datum: formatDate_(r[0]), wer: String(r[1]).trim(), sportart: String(r[2]).trim(),
    km: r[3] || 0, pace: formatPace_(r[4]), bestePace: formatPace_(r[5]), beschreibung: String(r[6] || '').trim()
  };
}

function checkActivity_(data) {
  if (!isDate_(data.datum) || !isPerson_(data.wer)) return 'Ungültiges Datum oder ungültige Person';
  if (typeof data.sportart !== 'string' || !/^[A-Za-zÄÖÜäöüß]{2,30}$/.test(data.sportart)) return 'Ungültige Sportart';
  if (data.km !== '' && !isNumber_(data.km, 0, 5000)) return 'Ungültige Distanz';
  if (!isPace_(data.pace) || !isPace_(data.bestePace)) return 'Ungültige Pace';
  return isText_(data.beschreibung, 300) ? null : 'Ungültige Notiz';
}

// "vorher" is the entry as the sender saw it. It must still be in that row, see rowProblem_.
function checkExpected_(data) {
  if (!isNumber_(data.row, 2, 1000000) || data.row % 1 !== 0) return 'Ungültige Zeile';
  return data.vorher && typeof data.vorher === 'object' ? null : 'Bitte die Seite neu laden';
}

function checkActivityChange_(data) { return checkExpected_(data) || checkActivity_(data); }

function addActivity_(data) {
  // If the answer to a save got lost, the page sends the same request again. It must not be added twice.
  var cache = CacheService.getScriptCache(), key = 'add-' + data.requestId;
  if (data.requestId && cache.get(key)) return null;
  var sheet = findTab_(ACTIVITIES_TAB);
  writeActivity_(sheet, sheet.getLastRow() + 1, data);
  if (data.requestId) cache.put(key, '1', 21600);
  return null;
}

function updateActivity_(data) {
  var sheet = findTab_(ACTIVITIES_TAB), problem = rowProblem_(sheet, data);
  if (!problem) writeActivity_(sheet, data.row, data);
  return problem;
}

function deleteActivity_(data) {
  var sheet = findTab_(ACTIVITIES_TAB), problem = rowProblem_(sheet, data);
  if (!problem) sheet.deleteRow(data.row);
  return problem;
}

function rowProblem_(sheet, data) {
  var now = readActivities_(sheet).find(function (a) { return a.row === data.row; });
  var same = now && ['datum', 'wer', 'sportart', 'km', 'pace', 'bestePace', 'beschreibung'].every(function (key) {
    return String(now[key]) === String(data.vorher[key]);
  });
  return same ? null : 'Dieser Eintrag wurde inzwischen geändert. Bitte aktualisieren und erneut versuchen';
}

function writeActivity_(sheet, row, data) {
  // Pace and note as plain text, otherwise the sheet turns "5:30" into a time of day.
  sheet.getRange(row, 5, 1, 3).setNumberFormat('@');
  writeRow_(sheet, row, [data.datum, data.wer, data.sportart, data.km || '', data.pace, data.bestePace, data.beschreibung]);
}

// ---- GOALS ----
function readLegacyGoals_(sheet) {
  return tabRows_(sheet).map(function (r) {
    return { wer: String(r[0]).trim(), kategorie: String(r[1]).trim(), ziel: Number(r[2]) || 0 };
  });
}

function readGoals_(sheet) {
  return tabRows_(sheet).map(function (r) {
    return { jahr: Number(r[0]), wer: r[1], kategorie: r[2], ziel: Number(r[3]) };
  });
}

function checkGoals_(data) {
  if (!isNumber_(data.jahr, LEGACY_GOALS_YEAR, 2100) || data.jahr % 1 !== 0) return 'Ungültiges Jahr';
  if (!Array.isArray(data.ziele) || !data.ziele.length || data.ziele.length > 100) return 'Ungültige Ziele';
  var valid = data.ziele.every(function (g) {
    return g && isPerson_(g.wer) && /^[A-Za-z]+_(km|n)$/.test(g.kategorie) && isNumber_(g.ziel, 0, 100000);
  });
  return valid ? null : 'Ungültige Ziele';
}

function saveGoals_(data) {
  var legacy = data.jahr === LEGACY_GOALS_YEAR;
  var sheet = legacy ? findTab_(LEGACY_GOALS_TAB) : openTab_(GOALS_TAB);
  var stored = legacy ? readLegacyGoals_(sheet) : readGoals_(sheet);
  function indexOf(g) {
    return stored.findIndex(function (s) {
      return (legacy || s.jahr === data.jahr) && s.wer === g.wer && s.kategorie === g.kategorie;
    });
  }
  if (legacy && data.ziele.some(function (g) { return indexOf(g) < 0; })) return 'Dieses Ziel gibt es für 2026 nicht';
  data.ziele.forEach(function (g) {
    var index = indexOf(g);
    if (index < 0) {
      sheet.appendRow([data.jahr, g.wer, g.kategorie, g.ziel]);
      stored.push({ jahr: data.jahr, wer: g.wer, kategorie: g.kategorie, ziel: g.ziel });
    } else if (stored[index].ziel !== g.ziel) {
      sheet.getRange(index + 2, legacy ? 3 : 4).setValue(g.ziel);
      stored[index].ziel = g.ziel;
    }
  });
  return null;
}

// ---- PAST YEARS ----
function readPastYears_(sheet) {
  return tabRows_(sheet).filter(function (r) { return r[0]; }).map(function (r) {
    return { jahr: Number(r[0]), wer: String(r[1]).trim(), km: Number(r[2]) || 0, pace: formatPace_(r[3]), bestePace: formatPace_(r[4]) };
  });
}

// ---- TRIATHLONS: one row each, found by its id, so saving twice cannot create a second one ----
function checkTriathlonId_(data) {
  return typeof data.id === 'string' && /^t-[0-9a-f-]{36}$/.test(data.id) ? null : 'Ungültige Triathlon-ID';
}

function checkTriathlon_(data) {
  var t = data.triathlon;
  if (!t || checkTriathlonId_(t)) return 'Ungültige Triathlon-ID';
  if (!isDate_(t.datum) || !isPerson_(t.wer)) return 'Ungültiges Datum oder ungültige Person';
  if (t.art !== 'Wettkampf' && t.art !== 'Training') return 'Ungültige Art';
  if (!isText_(t.name, 80)) return 'Ungültiger Name';
  var numbers = TRIATHLON_TAB.header.slice(TRIATHLON_TEXT_COLUMNS).every(function (key) { return isNumber_(t[key], 0, 200000); });
  if (!numbers) return 'Ungültige Distanz oder Zeit';
  var legs = ['swim', 'bike', 'run'];
  if (legs.some(function (l) { return (t[l + 'Km'] > 0) !== (t[l + 'Sec'] > 0); })) return 'Jede Disziplin braucht Distanz und Zeit';
  if (legs.filter(function (l) { return t[l + 'Sec'] > 0; }).length < 2) return 'Mindestens zwei Disziplinen nötig';
  return null;
}

function saveTriathlon_(data) {
  var sheet = openTab_(TRIATHLON_TAB), stored = readTriathlons_(sheet);
  var values = TRIATHLON_TAB.header.map(function (key) { return data.triathlon[key]; });
  var index = indexOfId_(stored, data.triathlon.id);
  if (index >= 0 && TRIATHLON_TAB.header.every(function (key, i) { return stored[index][key] === values[i]; })) return null;
  var row = index < 0 ? sheet.getLastRow() + 1 : index + 2;
  // Plain text first, otherwise the sheet turns dates and names such as "1.5" into its own date values.
  sheet.getRange(row, 1, 1, TRIATHLON_TEXT_COLUMNS).setNumberFormat('@');
  writeRow_(sheet, row, values);
  return null;
}

function deleteTriathlon_(data) {
  var sheet = findTab_(TRIATHLON_TAB), index = indexOfId_(readTriathlons_(sheet), data.id);
  if (index >= 0) sheet.deleteRow(index + 2);
  return null;
}

function readTriathlons_(sheet) {
  return tabRows_(sheet).map(function (r) {
    var t = {};
    TRIATHLON_TAB.header.forEach(function (key, i) { t[key] = i < TRIATHLON_TEXT_COLUMNS ? String(r[i]) : Number(r[i]); });
    return t;
  });
}

function indexOfId_(list, id) { return list.findIndex(function (t) { return t.id === id; }); }

// ---- CHECKS ----
function isPerson_(v) { return v === 'Basti' || v === 'Maggie'; }
function isNumber_(v, min, max) { return typeof v === 'number' && v >= min && v <= max; }
function isDate_(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
function isPace_(v) { return v === '' || (typeof v === 'string' && /^\d{1,2}:[0-5]\d$/.test(v)); }
// A leading = would be run as a formula by the sheet.
function isText_(v, max) { return typeof v === 'string' && v.length <= max && !/^\s*=/.test(v); }

// ---- SHEET ----
function findTab_(tab) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab.name); }

function openTab_(tab) {
  var sheet = findTab_(tab);
  if (!sheet) {
    sheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet(tab.name);
    sheet.appendRow(tab.header);
  }
  return sheet;
}

function tabRows_(sheet) { return sheet ? sheet.getDataRange().getValues().slice(1) : []; }

function writeRow_(sheet, row, values) {
  sheet.getRange(row, 1, 1, values.length).setValues([values]);
}

// Dates come back from the sheet as Date objects, or as text if typed that way.
function formatDate_(val) {
  if (!val) return '';
  var date = val instanceof Date ? val : new Date(String(val).trim());
  if (isNaN(date) || date.getFullYear() <= 2000) return String(val).trim();
  return date.getFullYear() + '-' + pad_(date.getMonth() + 1) + '-' + pad_(date.getDate());
}

// Older entries hold paces as a time of day: "04:55" became 4 hours 55 minutes and means 4 min 55 s per km.
function formatPace_(val) {
  if (!val) return '';
  if (val instanceof Date) return pad_(val.getHours()) + ':' + pad_(val.getMinutes());
  return String(val).trim();
}

function pad_(n) { return String(n).padStart(2, '0'); }

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
