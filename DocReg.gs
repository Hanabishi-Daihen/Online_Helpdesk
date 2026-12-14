/**
 * ═════════════════════════════════════════════════════════════════════
 *  DOCUMENT REGISTER — running numbers of issued documents (sheet DocRegister)
 *  one row per number: REF (CD-0001/26) · YEAR (26) · SEQ (1) · TYPE (LOD) · PROJECT · REV · TITLE · TIME · WHO
 *                      · STATUS (ISSUED / VOID) · NOTE
 *  • numbers run per TYPE and per year (Asia/Bangkok) and start again at 0001 every new year
 *  • a VOID number stays in the register and is never given again
 *  • DREG_START (Script Property) {TYPE:{yy:n}}: the next number of a year may be pushed forward
 *    (to carry on from a paper register), never back
 *  • dregTake_ must run inside withLock_ so two people saving at once never get the same number
 *  Other document types can be added to DREG_TYPES later, each with its own prefix and its own run of numbers.
 * ═════════════════════════════════════════════════════════════════════
 */
var DREG_SHEET = 'DocRegister', DREG_HEAD = ['REF', 'YEAR', 'SEQ', 'TYPE', 'PROJECT', 'REV', 'TITLE', 'TIME', 'WHO', 'STATUS', 'NOTE'];
var DREG_TYPES = { LOD: { pre: 'CD', name: 'List of Drawing' } };
var DREG_PRE = /^[A-Z]{1,6}$/;

function dregYY_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yy'); }
function dregFmt_(pre, seq, yy) { var s = String(seq); while (s.length < 4) s = '0' + s; return pre + '-' + s + '/' + yy; }
// "CD-0001/26" → { pre: 'CD', seq: 1, yy: '26' } (null when it is not a running number)
function dregParse_(ref) { var m = /^([A-Z]{1,6})-(\d{1,6})\/(\d{2})$/.exec(String(ref || '').trim().toUpperCase()); return m ? { pre: m[1], seq: Number(m[2]), yy: m[3] } : null; }
function dregSheet_() {
  var s = sheet_(DREG_SHEET, DREG_HEAD);
  if (s.getLastRow() === 0) s.appendRow(DREG_HEAD);
  if (s.getLastRow() === 1 && !schedProp_('DREG_SEEDED')) {   // first use: numbers typed by hand before this register existed
    schedProp_('DREG_SEEDED', '1');
    try { if (typeof lodRegSeed_ === 'function') lodRegSeed_(s); } catch (e) { errLog_(e, 'docSeed'); }
  }
  return s;
}
function dregRows_(type) {
  var s = dregSheet_(), n = s.getLastRow() - 1; if (n < 1) return [];
  var V = s.getRange(2, 1, n, DREG_HEAD.length).getDisplayValues(), out = [];
  for (var i = 0; i < V.length; i++) {
    var r = V[i]; if (!r[0] || (type && r[3] !== type)) continue;
    out.push({ row: i + 2, ref: r[0], yy: String(r[1]), seq: Number(r[2]) || 0, type: r[3], project: r[4], rev: r[5], title: r[6], time: r[7], who: r[8], st: r[9] || 'ISSUED', note: r[10] });
  }
  return out;
}
function dregAppend_(s, rows) {
  if (!rows.length) return;
  var rg = s.getRange(s.getLastRow() + 1, 1, rows.length, DREG_HEAD.length);
  try { rg.setNumberFormat('@'); } catch (e) {}
  rg.setValues(rows);
}
function dregStart_() { try { return JSON.parse(schedProp_('DREG_START') || '{}') || {}; } catch (e) { return {}; } }
// the next number of a type this year, without taking it
function dregPeek_(type, pre, R) {
  var yy = dregYY_(), max = 0, n = 0;
  (R || dregRows_(type)).forEach(function (x) { if (x.yy === yy) { n++; if (x.seq > max) max = x.seq; } });
  var st = Number((dregStart_()[type] || {})[yy]) || 0, seq = Math.max(max + 1, st, 1);
  return { yy: yy, seq: seq, next: dregFmt_(pre, seq, yy), used: n, pre: pre };
}
// take the next number (inside withLock_) → "CD-0001/26"
function dregTake_(type, pre, o, R) {
  var nx = dregPeek_(type, pre, R);
  dregAppend_(dregSheet_(), [[nx.next, nx.yy, String(nx.seq), type, o.project || '', o.rev || '', o.title || '', o.time || nowStr_(), o.who || '', 'ISSUED', o.note || '']]);
  return nx.next;
}
