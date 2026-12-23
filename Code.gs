/* =========================================================
   Code.gs ― 回答データの受け取り・検証・保存・保守
   （シートの見た目と集計式は Dashboard.gs、設問の定義は Definition.gs）

   はじめに：エディタ上部の関数から「setup」を選んで1回実行してください。
   ========================================================= */
var SH = { data: '回答データ', dash: '全体ダッシュボード', worry: '美容の悩み分析', age: '年齢別分析', budget: '予算分析', event: '目標・イベント分析',
  result: '診断結果分析', cross: 'クロス集計', def: 'データ定義・設定', log: '運用ログ', calc: '_計算' };
var HEAD = 2;                                    /* 回答データの見出し行数（1行目=キー、2行目=日本語名） */
/* 設定の初期値：[キー, 名前, 初期値, 説明]。シート「データ定義・設定」の3行目から並ぶ */
var SETTINGS = [
  ['target', '集計の対象', '初回のみ', '「初回のみ」：同じ端末での再診断を集計に入れない／「すべて」：再診断も入れる'],
  ['min', '少数セルの下限（人）', 5, 'クロス集計で、この人数より少ない組み合わせを「○未満」と表示して伏せる'],
  ['keep', 'データ保持期間（か月）', 24, 'これより古い回答を毎日自動で削除。サイトの config.js の retentionMonths とそろえる'],
  ['perMin', '1分あたりの受付上限（件）', 60, '超えた分は保存せず、利用者の端末から後で自動的に送り直される'],
  ['perDay', '1日あたりの受付上限（件）', 5000, 'いたずら投稿でシートがあふれるのを防ぐ'],
  ['minSec', '最短の回答時間（秒）', 20, 'これより短い回答は保存するが、集計には入れない（集計対象=0）'],
  ['open', '受付', 'ON', 'OFFにすると新しい保存を止める（診断サイトはそのまま使える）']
];
var SET_ROW = 3;

/* ---------- メニュー ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('垢抜け分析')
    .addItem('初期設定・分析シートを作り直す', 'setup')
    .addSeparator().addItem('表示確認用のサンプルを入れる', 'addSamples').addItem('サンプルを消す', 'removeSamples')
    .addSeparator().addItem('バックアップを作る（コピーを保存）', 'backup').addItem('保持期間を過ぎた回答を今すぐ消す', 'purge')
    .addToUi();
}

/* 何回実行しても、回答データと設定は消えません */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Tokyo');
  var set = readSettings_(ss);
  syncData_(ss); ensureLog_(ss);
  buildAnalysis_(ss, set);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'purge') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('purge').timeBased().everyDays(1).atHour(4).inTimezone('Asia/Tokyo').create();
  clearCache_();
  var v = DEF.questionVersion + ' / ' + DEF.logicVersion, p = PropertiesService.getScriptProperties();
  if (p.getProperty('version') !== v) { event_(ss, 'バージョン更新', '設問 ' + DEF.questionVersion + '・ロジック ' + DEF.logicVersion); p.setProperty('version', v); }
  event_(ss, '初期設定', '分析シートを作成・更新');
}

/* ---------- 受け口 ---------- */
function doGet() { return json_({ ok: true, service: 'akanuke-roadmap', questionVersion: DEF.questionVersion }); }   /* 動作確認用。回答は返さない */

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > 12000) return json_({ ok: false, code: 'invalid', detail: 'size' });
    var b; try { b = JSON.parse(raw); } catch (x) { return json_({ ok: false, code: 'invalid', detail: 'json' }); }
    if (!b || b.v !== 1 || !isId_(b.id)) return json_({ ok: false, code: 'invalid', detail: 'id' });
    if (b.action === 'delete') return json_(remove_(b.id));
    if (b.action !== 'submit') return json_({ ok: false, code: 'invalid', detail: 'action' });
    return json_(submit_(b));
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, code: 'server' });
  }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function isId_(s) { return typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s); }

function submit_(b) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), set = cachedSettings_(ss), now = new Date();
  if (set.open !== 'ON') return { ok: false, code: 'closed' };
  if (b.qv !== DEF.questionVersion) return { ok: false, code: 'version' };       /* 端末側で控えておき、更新後に送り直される */
  var bad = validate_(b, now);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, code: 'busy' };
  try {
    var cache = CacheService.getScriptCache(), mk = 'm' + Math.floor(now.getTime() / 60000), m = Number(cache.get(mk) || 0);
    var today = jstDay_(now), log = dayLog_(ss, today);
    if (m >= set.perMin || log.v[1] + log.v[2] >= set.perDay) { if (m <= set.perMin) log.add(5); cache.put(mk, String(m + 1), 120); return { ok: false, code: 'limit' }; }
    cache.put(mk, String(m + 1), 120);
    if (bad) { log.add(4); return { ok: false, code: 'invalid', detail: bad }; }
    var sh = ss.getSheetByName(SH.data);
    if (findId_(sh, b.id)) { log.add(3); return { ok: true, duplicate: true }; }
    var keys = headerKeys_(sh), rec = toRecord_(b, now, set);
    sh.appendRow(keys.map(function (k) { return rec[k] === undefined ? '' : safe_(rec[k]); }));
    SpreadsheetApp.flush();
    log.add(b.retry > 0 ? 2 : 1); if (rec.use === 0) log.add(7);
    return { ok: true };                                                           /* 書き込みが終わってから成功を返す */
  } finally { lock.releaseLock(); }
}

function remove_(id) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, code: 'busy' };
  try {
    var cache = CacheService.getScriptCache(), k = 'd' + Math.floor(Date.now() / 60000), n = Number(cache.get(k) || 0);
    if (n >= 30) return { ok: false, code: 'limit' }; cache.put(k, String(n + 1), 120);
    var sh = ss.getSheetByName(SH.data), r = findId_(sh, id);
    if (r) { deleteRows_(sh, r, 1); SpreadsheetApp.flush(); dayLog_(ss, jstDay_(new Date())).add(6); }
    return { ok: true, deleted: r ? 1 : 0 };
  } finally { lock.releaseLock(); }
}
function findId_(sh, id) {
  if (sh.getLastRow() <= HEAD) return 0;
  var c = sh.getRange(HEAD + 1, 1, sh.getLastRow() - HEAD, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return c ? c.getRow() : 0;
}
/* 固定行以外をすべて消すとエラーになるので、足りないときは空行を足してから消す */
function deleteRows_(sh, from, n) { if (sh.getMaxRows() - HEAD <= n) sh.insertRowsAfter(sh.getMaxRows(), 1); sh.deleteRows(from, n); }

/* ---------- 検証：定義にある選択肢・範囲の値だけを受け付ける ---------- */
function validate_(b, now) {
  var a = b.a, r = b.r, i, q;
  if (!a || typeof a !== 'object' || !r || typeof r !== 'object') return 'shape';
  var known = {}; DEF.questions.forEach(function (x) { known[x.id] = x; });
  for (var k in a) if (!known[k]) return 'q:' + k;
  for (i = 0; i < DEF.questions.length; i++) {
    q = DEF.questions[i]; var v = a[q.id];
    if (v === undefined) { if (!q.group) return 'missing:' + q.id; continue; }
    if (q.type === 'scale') { if (!isInt_(v, 0, 10)) return 'scale:' + q.id; continue; }
    var ids = q.options.map(function (o) { return o[0]; });
    if (q.type === 'multi') {
      if (!Array.isArray(v) || !v.length || v.length > ids.length) return 'multi:' + q.id;
      var seen = {}; for (var j = 0; j < v.length; j++) { if (typeof v[j] !== 'string' || ids.indexOf(v[j]) < 0 || seen[v[j]]) return 'opt:' + q.id; seen[v[j]] = 1; }
      if (v.length > 1 && q.options.some(function (o) { return o[2] && v.indexOf(o[0]) >= 0; })) return 'only:' + q.id;
    } else if (typeof v !== 'string' || ids.indexOf(v) < 0) return 'opt:' + q.id;
  }
  if (a.q5.indexOf(a.q6) < 0) return 'q6'; if (a.q8.indexOf(a.q9) < 0) return 'q9';
  if (!isInt_(b.yen, 0, 300000)) return 'yen';
  if (!isInt_(b.sec, 0, 86400) || !(b.attempt === 1 || b.attempt === 2) || !isInt_(b.retry || 0, 0, 99)) return 'meta';
  if (typeof b.lv !== 'string' || !/^[\w.]{1,12}$/.test(b.lv)) return 'lv';
  var d = days_(b.target, now); if (d === null || d < -14 || d > 735) return 'target';    /* 送り直しで数日遅れて届く場合がある */
  var cats = DEF.categories.map(function (c) { return c[0]; });
  function list(x, n) { return Array.isArray(x) && x.length >= 1 && x.length <= n && x.every(function (y, z) { return cats.indexOf(y) >= 0 && x.indexOf(y) === z; }); }
  if (!list(r.rank, 5) || r.rank.length !== 5 || !list(r.focus, 5)) return 'rank';
  if (!r.score || Object.keys(r.score).length !== cats.length) return 'score';
  for (i = 0; i < cats.length; i++) if (!isInt_(r.score[cats[i]], 0, 100)) return 'score';
  if (!isInt_(r.stages, 1, 30)) return 'stages';
  return '';
}
function isInt_(v, lo, hi) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi; }
/* 「=」などで始まる文字が式として実行されるのを防ぐ（検証を通った値は定義済みの文字だけだが、二重に守る） */
function safe_(v) { return typeof v === 'string' && /^[=+\-@\t\r\n]/.test(v) ? "'" + v : v; }

/* ---------- 日付（日本時間） ---------- */
function jstDay_(d) { return Math.floor((d.getTime() + 9 * 3600e3) / 864e5); }               /* 1970/1/1からの日数 */
function dayDate_(n) { return new Date(n * 864e5 - 9 * 3600e3); }                            /* その日の0時（日本時間） */
function days_(s, now) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : ''); if (!m) return null;
  var t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); if (t.getUTCMonth() !== +m[2] - 1 || t.getUTCDate() !== +m[3]) return null;
  return Math.round(t.getTime() / 864e5) - jstDay_(now);
}
var PERIODS = [['p1', '7日以内', 7], ['p2', '1ヶ月プラン（〜45日）', 45], ['p3', '3ヶ月プラン（〜135日）', 135], ['p4', '6ヶ月プラン（〜270日）', 270], ['p5', '1年プラン（271日〜）', 99999]];

/* ---------- 回答データの列 ---------- */
/* 1つだけ選ぶ設問は「ID:名前」、複数選べる設問は選択肢ごとの列に 1/0 で保存する */
function columns_() {
  var c = [['id', '診断ID'], ['at', '診断完了日時'], ['day', '日付'], ['attempt', '初回・再診断'], ['use', '集計対象(1/0)'], ['lv', 'ロジック版'], ['qv', '設問版'], ['target', '目標日'], ['left', '残り日数'], ['period', '計画の期間']];
  DEF.questions.forEach(function (q) {
    var t = q.text.replace(/[？?]$/, '');
    if (q.type === 'multi') q.options.forEach(function (o) { c.push([q.id + '.' + o[0], t + '：' + o[1]]); });
    else c.push([q.id, t]);
    if (q.id === 'q8') c.push(['q8_text', '選んだ悩み（一覧）']);
    if (q.id === 'q14') c.push(['yen', '月間予算（円）']);
    if (q.id === 'q19') c.push(['love_flag', '会話・恋愛の苦手あり(1/0)']);
  });
  for (var i = 1; i <= 5; i++) c.push(['rank' + i, '優先順位' + i + '位']);
  DEF.categories.forEach(function (x) { c.push(['top3.' + x[0], 'TOP3入り：' + x[1]]); });
  DEF.categories.forEach(function (x) { c.push(['score.' + x[0], 'スコア：' + x[1]]); });
  c.push(['focus', '推奨行動カテゴリー'], ['stages', 'ロードマップの区切り数']);
  return c;
}
function toRecord_(b, now, set) {
  var a = b.a, r = { id: b.id, at: now, day: dayDate_(jstDay_(now)), attempt: b.attempt === 1 ? '初回' : '再診断', use: b.sec < set.minSec ? 0 : 1, lv: b.lv, qv: b.qv };
  var left = days_(b.target, now), cat = {}; DEF.categories.forEach(function (c) { cat[c[0]] = c[0] + ':' + c[1]; });
  r.target = dayDate_(jstDay_(now) + left); r.left = left;
  r.period = PERIODS.filter(function (p) { return left <= p[2]; }).map(function (p) { return p[0] + ':' + p[1]; })[0];
  DEF.questions.forEach(function (q) {
    var v = a[q.id];
    if (q.type === 'multi') q.options.forEach(function (o) { r[q.id + '.' + o[0]] = v === undefined ? '' : v.indexOf(o[0]) >= 0 ? 1 : 0; });
    else if (v !== undefined) r[q.id] = q.type === 'scale' ? v : v + ':' + q.options.filter(function (o) { return o[0] === v; })[0][1];
  });
  r.q8_text = DEF.questions.filter(function (q) { return q.id === 'q8'; })[0].options.filter(function (o) { return a.q8.indexOf(o[0]) >= 0; }).map(function (o) { return o[1]; }).join('、');
  r.yen = b.yen; r.love_flag = a.q19 === 'none' ? 0 : 1;
  b.r.rank.forEach(function (c, i) { r['rank' + (i + 1)] = cat[c]; });
  DEF.categories.forEach(function (c) { r['top3.' + c[0]] = b.r.rank.slice(0, 3).indexOf(c[0]) >= 0 ? 1 : 0; r['score.' + c[0]] = b.r.score[c[0]]; });
  r.focus = b.r.focus.map(function (c) { return cat[c].split(':')[1]; }).join('、'); r.stages = b.r.stages;
  return r;
}
function headerKeys_(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]; }

/* 列をそろえる。設問が増えたときは右端に列を足し、今までの列や回答は動かさない */
function syncData_(ss) {
  var sh = ss.getSheetByName(SH.data) || ss.insertSheet(SH.data), cols = columns_();
  var keys = sh.getLastColumn() ? headerKeys_(sh) : [], label = {}; cols.forEach(function (c) { label[c[0]] = c[1]; });
  cols.forEach(function (c) { if (keys.indexOf(c[0]) < 0) keys.push(c[0]); });
  if (sh.getMaxColumns() < keys.length) sh.insertColumnsAfter(sh.getMaxColumns(), keys.length - sh.getMaxColumns());
  var old = sh.getLastRow() >= 2 ? sh.getRange(2, 1, 1, keys.length).getValues()[0] : [];
  sh.getRange(1, 1, 2, keys.length).setValues([keys, keys.map(function (k, i) { return label[k] || old[i] || k; })]);
  sh.getRange(1, 1, 1, keys.length).setFontColor('#8a8a84').setFontSize(8);
  sh.getRange(2, 1, 1, keys.length).setBackground('#0b0b0c').setFontColor('#ffffff').setFontWeight('bold').setWrap(true).setVerticalAlignment('middle');
  sh.setFrozenRows(HEAD); sh.setFrozenColumns(1);
  var n = Math.max(1, sh.getMaxRows() - HEAD);
  sh.getRange(HEAD + 1, keys.indexOf('at') + 1, n, 1).setNumberFormat('yyyy/mm/dd hh:mm');
  sh.getRange(HEAD + 1, keys.indexOf('day') + 1, n, 1).setNumberFormat('yyyy/mm/dd');
  sh.getRange(HEAD + 1, keys.indexOf('target') + 1, n, 1).setNumberFormat('yyyy/mm/dd');
  sh.setRowHeight(2, 60);
}

/* ---------- 設定 ---------- */
function readSettings_(ss) {
  var o = {}, sh = ss.getSheetByName(SH.def), v = sh ? sh.getRange(SET_ROW, 2, SETTINGS.length, 1).getValues() : [];
  SETTINGS.forEach(function (s, i) {
    var x = v[i] ? v[i][0] : '';
    if (typeof s[2] === 'number') { x = x === '' ? NaN : Number(x); o[s[0]] = isFinite(x) && x >= (s[0] === 'minSec' ? 0 : 1) ? Math.floor(x) : s[2]; }
    else o[s[0]] = x === '' ? s[2] : String(x);
  });
  return o;
}
function cachedSettings_(ss) {
  var c = CacheService.getScriptCache(), s = c.get('set'); if (s) return JSON.parse(s);
  var o = readSettings_(ss); c.put('set', JSON.stringify(o), 120); return o;           /* 設定の変更は2分以内に反映 */
}
function clearCache_() { CacheService.getScriptCache().remove('set'); }

/* ---------- 運用ログ（診断IDなど個別の識別情報は書かない） ---------- */
var LOG_HEAD = ['日付', '保存成功', '送り直しで成功', '重複を除外', '内容エラー', '件数制限', '削除の依頼', '集計対象外'];
function ensureLog_(ss) {
  if (ss.getSheetByName(SH.log)) return; var sh = ss.insertSheet(SH.log);
  sh.getRange(1, 1, 1, 8).setValues([LOG_HEAD]); sh.getRange(1, 10, 1, 3).setValues([['日時', '種類', '内容']]);
  [[1, 8], [10, 3]].forEach(function (x) { sh.getRange(1, x[0], 1, x[1]).setBackground('#0b0b0c').setFontColor('#ffffff').setFontWeight('bold'); });
  sh.setFrozenRows(1); sh.getRange(2, 1, sh.getMaxRows() - 1, 1).setNumberFormat('yyyy/mm/dd'); sh.getRange(2, 10, sh.getMaxRows() - 1, 1).setNumberFormat('yyyy/mm/dd hh:mm');
  sh.setColumnWidth(12, 360);
}
/* 1日1行。新しい日を上に足す */
function dayLog_(ss, day) {
  var sh = ss.getSheetByName(SH.log), v = sh.getRange(2, 1, 1, 8).getValues()[0], d = v[0] ? jstDay_(new Date(v[0])) : null;
  if (d !== day) {
    var n = Math.min(sh.getMaxRows() - 1, 800); var old = sh.getRange(2, 1, n - 1, 8).getValues();
    sh.getRange(3, 1, n - 1, 8).setValues(old); v = [dayDate_(day), 0, 0, 0, 0, 0, 0, 0]; sh.getRange(2, 1, 1, 8).setValues([v]);
  }
  v = v.map(function (x, i) { return i ? Number(x) || 0 : x; });
  return { v: v, add: function (i) { v[i]++; sh.getRange(2, i + 1).setValue(v[i]); } };
}
function event_(ss, kind, text) {
  var sh = ss.getSheetByName(SH.log), n = Math.min(sh.getMaxRows() - 1, 500), old = sh.getRange(2, 10, n - 1, 3).getValues();
  sh.getRange(3, 10, n - 1, 3).setValues(old); sh.getRange(2, 10, 1, 3).setValues([[new Date(), kind, text]]);
}

/* ---------- 保守 ---------- */
function purge() {                                                                    /* 毎日4時台に自動で実行 */
  var ss = SpreadsheetApp.getActiveSpreadsheet(), lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sh = ss.getSheetByName(SH.data), last = sh.getLastRow(); if (last <= HEAD) return;
    var keep = readSettings_(ss).keep, lim = new Date(); lim.setMonth(lim.getMonth() - keep);
    var col = headerKeys_(sh).indexOf('at') + 1, v = sh.getRange(HEAD + 1, col, last - HEAD, 1).getValues(), n = 0;
    for (var i = v.length - 1; i >= 0; i--) if (v[i][0] && new Date(v[i][0]) < lim) { deleteRows_(sh, HEAD + 1 + i, 1); n++; if (n >= 500) break; }
    if (n) event_(ss, '期限切れの削除', n + '件（保持' + keep + 'か月）');
  } finally { lock.releaseLock(); }
}
function backup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), name = ss.getName() + '_バックアップ_' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd_HHmm');
  ss.copy(name); event_(ss, 'バックアップ', name); ss.toast('マイドライブに「' + name + '」を保存しました');
}

/* ---------- 表示確認用のサンプル（IDが 00000000-0000 で始まる） ---------- */
var SAMPLE = '00000000-0000-4000-8000-';
function addSamples() {
  removeSamples(); var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(SH.data), keys = headerKeys_(sh), rows = [], set = readSettings_(ss);
  function pick(l) { return l[Math.floor(Math.pow(Math.random(), 1.4) * l.length)]; }
  for (var i = 0; i < 120; i++) {
    var a = {}, now = new Date(Date.now() - Math.floor(Math.random() * 40) * 864e5);
    DEF.questions.forEach(function (q) {
      if (q.group && Math.random() < .7) return;
      if (q.id === 'q6') { a.q6 = pick(a.q5); return; } if (q.id === 'q9') { a.q9 = pick(a.q8); return; }
      if (q.type === 'scale') { a[q.id] = Math.floor(Math.random() * 11); return; }
      var ids = q.options.filter(function (o) { return !o[2]; }).map(function (o) { return o[0]; });
      if (q.type === 'multi') { a[q.id] = ids.filter(function (x, j) { return Math.random() < .5 / (1 + j * .12); }); if (!a[q.id].length) a[q.id] = [ids[0]]; } else a[q.id] = pick(ids);
    });
    var yen = { y0: 0, y1: 500, y2: 2000, y3: 4000, y4: 7500, y5: 15000, y6: 20000, free: 3000 }[a.q14], cats = DEF.categories.map(function (c) { return c[0]; }), score = {};
    cats.forEach(function (c, j) { score[c] = Math.round(30 + Math.random() * 55 - j * 1.5); }); var rank = cats.slice().sort(function (x, y) { return score[y] - score[x]; }).slice(0, 5);
    var d = dayDate_(jstDay_(now) + pick([90, 53, 182, 365, 31, 5])), t = Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd');
    var rec = toRecord_({ id: SAMPLE + ('00000000000' + i).slice(-12), a: a, yen: yen, sec: 200, attempt: Math.random() < .9 ? 1 : 2, lv: DEF.logicVersion, qv: DEF.questionVersion, target: t, r: { rank: rank, score: score, focus: rank.slice(0, 3), stages: 4 } }, now, set);
    rows.push(keys.map(function (k) { return rec[k] === undefined ? '' : safe_(rec[k]); }));
  }
  var from = Math.max(sh.getLastRow(), HEAD) + 1; if (sh.getMaxRows() < from + rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length);
  sh.getRange(from, 1, rows.length, keys.length).setValues(rows); event_(ss, 'サンプル', '表示確認用を' + rows.length + '件追加');
}
function removeSamples() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(SH.data), last = sh.getLastRow(); if (last <= HEAD) return;
  var v = sh.getRange(HEAD + 1, 1, last - HEAD, 1).getValues(), end = -1, n = 0;
  for (var i = v.length - 1; i >= -1; i--) {
    var s = i >= 0 && String(v[i][0]).indexOf(SAMPLE) === 0;
    if (s && end < 0) end = i; if (!s && end >= 0) { deleteRows_(sh, HEAD + 2 + i, end - i); n += end - i; end = -1; }
  }
  if (n) event_(ss, 'サンプル', n + '件を削除');
}
