/* =========================================================
   Dashboard.gs ― 分析シートを作る
   ・集計はすべてスプレッドシートの関数（COUNTIFS など）なので、
     回答が1行増えるたびに自動で数字とグラフが変わります
   ・人数の元データは非表示シート「_計算」に置き、画面側では少ない人数を伏せます
   ========================================================= */
var INK = '#0b0b0c', RED = '#d4330f', SOFT = '#f4f4f1', LINE = '#deded9', SUBC = '#6b6b66';

function buildAnalysis_(ss, set) {
  var B = new Builder_(ss, set);
  /* シートの並び：ダッシュボードを先頭に見せたいので、最後に順番を整える */
  [SH.def, SH.calc, SH.dash, SH.worry, SH.age, SH.budget, SH.event, SH.result, SH.cross].forEach(function (n) { B.sheet(n); });
  defSheet_(B); baseCalc_(B);
  worrySheet_(B); ageSheet_(B); budgetSheet_(B); eventSheet_(B); resultSheet_(B); crossSheet_(B); dashSheet_(B);
  B.flush();
  [SH.data, SH.dash, SH.worry, SH.age, SH.budget, SH.event, SH.result, SH.cross, SH.def, SH.log, SH.calc].forEach(function (n, i) { var s = ss.getSheetByName(n); ss.setActiveSheet(s); ss.moveActiveSheet(i + 1); });
  ss.getSheetByName(SH.calc).hideSheet(); ss.setActiveSheet(ss.getSheetByName(SH.dash));
}

function colName_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; }
function qdef_(id) { return DEF.questions.filter(function (q) { return q.id === id; })[0]; }
function opts_(id) { return qdef_(id).options.map(function (o) { return [o[0], o[1]]; }); }

/* ---------- 書き込みをまとめる道具 ---------- */
function Builder_(ss, set) {
  this.ss = ss; this.set = set; this.w = {}; this.keys = headerKeys_(ss.getSheetByName(SH.data)); this.calcRow = 1;
}
Builder_.prototype.sheet = function (name) {
  var s = this.ss.getSheetByName(name) || this.ss.insertSheet(name);
  s.getCharts().forEach(function (c) { s.removeChart(c); }); s.setConditionalFormatRules([]);
  var all = s.getRange(1, 1, s.getMaxRows(), s.getMaxColumns()); all.breakApart(); all.clearDataValidations(); s.clear(); s.setHiddenGridlines(true);
  return s;
};
Builder_.prototype.need = function (name, r, c) { var s = this.ss.getSheetByName(name); if (s.getMaxRows() < r) s.insertRowsAfter(s.getMaxRows(), r - s.getMaxRows()); if (s.getMaxColumns() < c) s.insertColumnsAfter(s.getMaxColumns(), c - s.getMaxColumns()); return s; };
Builder_.prototype.put = function (name, r, c, rows) { this.need(name, r + rows.length, c + rows[0].length); this.ss.getSheetByName(name).getRange(r, c, rows.length, rows[0].length).setValues(rows); };
Builder_.prototype.range = function (name, r, c, h, w) { return this.need(name, r + h - 1, c + w - 1).getRange(r, c, h, w); };
Builder_.prototype.flush = function () { SpreadsheetApp.flush(); };
/* 回答データの列全体。例："'回答データ'!$F:$F" */
Builder_.prototype.col = function (key) { var i = this.keys.indexOf(key); if (i < 0) throw new Error('列がありません: ' + key); var n = colName_(i + 1); return "'" + SH.data + "'!$" + n + ':$' + n; };
Builder_.prototype.setting = function (key) { for (var i = 0; i < SETTINGS.length; i++) if (SETTINGS[i][0] === key) return "'" + SH.def + "'!$B$" + (SET_ROW + i); };
/* 条件つき件数。pairs = [列キー, 条件（式の文字列）] を並べたもの */
Builder_.prototype.base = function () { return this.col('use') + ',1,' + this.col('attempt') + ',' + this.ATT; };
Builder_.prototype.crit = function (pairs) { var me = this; return (pairs || []).map(function (p) { return ',' + (p[0].indexOf('!') >= 0 || p[0].indexOf('(') >= 0 ? p[0] : me.col(p[0])) + ',' + p[1]; }).join(''); };
Builder_.prototype.count = function (pairs) { return 'COUNTIFS(' + this.base() + this.crit(pairs) + ')'; };
Builder_.prototype.avg = function (key, pairs) { return 'IFERROR(AVERAGEIFS(' + this.col(key) + ',' + this.base() + this.crit(pairs) + '),"―")'; };
/* _計算 に表を置いて、セルの場所を返す関数をもらう */
Builder_.prototype.calc = function (h, w, fn) {
  var r0 = this.calcRow, rows = []; for (var i = 0; i < h; i++) { rows.push([]); for (var j = 0; j < w; j++) { var v = fn(i, j); rows[i].push(v); } }
  this.put(SH.calc, r0, 1, rows); this.calcRow += h + 1;
  var f = function (i, j) { return "'" + SH.calc + "'!$" + colName_(j + 1) + '$' + (r0 + i); };
  f.colRange = function (j) { return "'" + SH.calc + "'!$" + colName_(j + 1) + '$' + r0 + ':$' + colName_(j + 1) + '$' + (r0 + h - 1); };
  return f;
};
/* 選択肢 → 条件 */
function single_(key, id) { return [key, '"' + id + ':*"']; }
function multi_(key, id) { return [key + '.' + id, '1']; }

/* ---------- 見た目 ---------- */
Builder_.prototype.title = function (name, text, sub, width) {
  var s = this.need(name, 4, width || 12);
  this.put(name, 1, 1, [[text]]); this.put(name, 2, 1, [[sub]]);
  s.getRange(1, 1).setFontSize(18).setFontWeight('bold'); s.getRange(2, 1).setFontColor(SUBC); s.setRowHeight(1, 36);
};
Builder_.prototype.head = function (name, r, c, cells, title) {
  if (title) { this.put(name, r - 1, c, [[title]]); this.range(name, r - 1, c, 1, 1).setFontWeight('bold').setFontSize(12); }
  this.put(name, r, c, [cells]); this.range(name, r, c, 1, cells.length).setBackground(INK).setFontColor('#ffffff').setFontWeight('bold').setWrap(true).setVerticalAlignment('middle');
};
Builder_.prototype.body = function (name, r, c, rows, formats) {
  this.put(name, r, c, rows); var me = this;
  this.range(name, r, c, rows.length, rows[0].length).setBorder(null, null, true, null, null, true, LINE, SpreadsheetApp.BorderStyle.SOLID);
  (formats || []).forEach(function (f, i) { if (f) me.range(name, r, c + i, rows.length, 1).setNumberFormat(f); });
};
Builder_.prototype.heat = function (name, r, c, h, w) {
  var s = this.ss.getSheetByName(name), rules = s.getConditionalFormatRules();
  rules.push(SpreadsheetApp.newConditionalFormatRule().setGradientMinpointWithValue('#ffffff', SpreadsheetApp.InterpolationType.NUMBER, '0').setGradientMaxpointWithValue('#f2a38f', SpreadsheetApp.InterpolationType.NUMBER, '0.8').setRanges([s.getRange(r, c, h, w)]).build());
  s.setConditionalFormatRules(rules);
};
Builder_.prototype.widths = function (name, list) { var s = this.need(name, 1, list.length); list.forEach(function (w, i) { s.setColumnWidth(i + 1, w); }); };
Builder_.prototype.chart = function (name, type, ranges, r, c, o) {
  var s = this.ss.getSheetByName(name), b = s.newChart().setChartType(type); ranges.forEach(function (x) { b = b.addRange(x); });
  b = b.setNumHeaders(1).setPosition(r, c, 0, 0).setOption('title', o.title).setOption('width', o.w || 540).setOption('height', o.h || 300).setOption('colors', o.colors || [INK]).setOption('legend', { position: o.legend || 'none' });
  if (type !== Charts.ChartType.PIE) b = b.setOption('hAxis.minValue', 0).setOption('vAxis.minValue', 0);
  if (o.x) for (var k in o.x) b = b.setOption(k, o.x[k]);
  s.insertChart(b.build());
};

/* 伏せ字：1人以上・下限未満なら「5未満」 */
Builder_.prototype.mask = function (raw, shown) { return 'IF(AND(' + raw + '>0,' + raw + '<' + this.setting('min') + '),' + this.setting('min') + '&"未満",' + (shown || raw) + ')'; };

/* 並べかえ済みランキング。items=[[名前, 件数の式]] を多い順に n 件 */
Builder_.prototype.rank = function (name, r, c, items, n, denom, o) {
  o = o || {}; var N = items.length;
  var k = this.calc(N, 3, function (i, j) { return j === 0 ? items[i][0] : j === 1 ? '=' + items[i][1] : null; }), r0 = this.calcRow - N - 1;
  this.put(SH.calc, r0, 3, items.map(function (x, i) { return ['=B' + (r0 + i) + '+' + (N - i) + '/1000000']; }));   /* 同数のときは上の項目を先に */
  var rows = [];
  for (var i = 0; i < n; i++) {
    var L = 'LARGE(' + k.colRange(2) + ',' + (i + 1) + ')', v = 'INT(' + L + ')', lab = 'INDEX(' + k.colRange(0) + ',MATCH(' + L + ',' + k.colRange(2) + ',0))', hide = o.guard ? o.guard + '<' + this.setting('min') + ',"",' : '';
    var wrap = function (x) { return '=' + (hide ? 'IF(' + hide : '') + 'IF(' + v + '<1,"",' + x + ')' + (hide ? ')' : ''); };
    rows.push([i + 1, wrap(lab), wrap(o.mask ? this.mask(v) : v), wrap(o.mask ? this.mask(v, v + '/' + denom) : v + '/' + denom)]);
  }
  this.head(name, r, c, ['順位', o.label || '項目', o.unit || '人数', '割合'], o.title);
  this.body(name, r + 1, c, rows, [null, null, '#,##0', '0%']);
  this.range(name, r + 1, c, n, 1).setHorizontalAlignment('center'); this.range(name, r + 1, c + 2, n, 2).setHorizontalAlignment('right');
  return k;
};

/* クロス表：人数と割合（列ごとの人数を分母）。rows/cols = [[名前, 条件ペア]] */
Builder_.prototype.cross = function (name, r, rows, cols, o) {
  var me = this, H = rows.length, W = cols.length;
  var raw = this.calc(H + 1, W, function (i, j) { return '=' + me.count(i === 0 ? cols[j][1] : cols[j][1].concat(rows[i - 1][1])); });
  this.head(name, r, 1, [o.rowName].concat(cols.map(function (x) { return x[0]; })), o.title + '（割合）');
  this.body(name, r + 1, 1, [['回答者数']].concat(rows.map(function (x) { return [x[0]]; })));
  var pct = [], num = [];
  for (var i = 0; i <= H; i++) { pct.push([]); num.push([]); for (var j = 0; j < W; j++) { var x = raw(i, j), n = raw(0, j);
    num[i].push('=' + me.mask(x)); pct[i].push(i === 0 ? '=' + me.mask(x) : '=IF(' + n + '<' + me.setting('min') + ',"―",' + me.mask(x, x + '/' + n) + ')'); } }
  this.body(name, r + 1, 2, pct); this.range(name, r + 1, 2, 1, W).setNumberFormat('#,##0"人"').setFontWeight('bold').setBackground(SOFT);
  this.range(name, r + 2, 2, H, W).setNumberFormat('0%').setHorizontalAlignment('right'); this.heat(name, r + 2, 2, H, W);
  var c2 = W + 3; this.head(name, r, c2, [o.rowName].concat(cols.map(function (x) { return x[0]; })), o.title + '（人数）');
  this.body(name, r + 1, c2, [['回答者数']].concat(rows.map(function (x) { return [x[0]]; }))); this.body(name, r + 1, c2 + 1, num);
  this.range(name, r + 1, c2 + 1, 1, W).setFontWeight('bold').setBackground(SOFT); this.range(name, r + 1, c2 + 1, H + 1, W).setNumberFormat('#,##0').setHorizontalAlignment('right');
  return { next: r + H + 5, raw: raw };
};

/* ---------- 軸 ---------- */
function axisSingle_(qid, key) { return opts_(qid).map(function (o) { return [o[1], [single_(key || qid, o[0])]]; }); }
function axisMulti_(qid) { return opts_(qid).map(function (o) { return [o[1], [multi_(qid, o[0])]]; }); }
function axisCat_(key) { return DEF.categories.map(function (c) { return [c[1], [single_(key, c[0])]]; }); }
var BANDS = [['0円', 0, 0], ['1,000円未満', 1, 999], ['1,000〜3,000円', 1000, 2999], ['3,000〜5,000円', 3000, 4999], ['5,000円以上', 5000, 9999999]];
var FINE = [['0円', 0, 0], ['1,000円未満', 1, 999], ['1,000〜3,000円', 1000, 2999], ['3,000〜5,000円', 3000, 4999], ['5,000〜10,000円', 5000, 9999], ['10,000〜20,000円', 10000, 19999], ['20,000円以上', 20000, 9999999]];
function axisYen_(b) { return b.map(function (x) { return [x[0], [['yen', '">=' + x[1] + '"'], ['yen', '"<=' + x[2] + '"']]]; }); }
function axisPeriod_() { return PERIODS.map(function (p) { return [p[1].replace(/（.*/, ''), [single_('period', p[0])]]; }); }

/* ---------- ⑨ データ定義・設定 ---------- */
function defSheet_(B) {
  var n = SH.def, s = B.need(n, 40, 12);
  B.title(n, 'データ定義・設定', '黄色のセルだけ変更できます。受付や上限の変更は、2分以内に反映されます。', 12);
  SETTINGS.forEach(function (x, i) { B.put(n, SET_ROW + i, 1, [[x[1], B.set[x[0]], x[3]]]); });
  B.range(n, SET_ROW, 2, SETTINGS.length, 1).setBackground('#fff3c4').setHorizontalAlignment('center').setFontWeight('bold');
  var dv = function (l) { return SpreadsheetApp.newDataValidation().requireValueInList(l, true).setAllowInvalid(false).build(); };
  B.range(n, SET_ROW, 2, 1, 1).setDataValidation(dv(['初回のみ', 'すべて'])); B.range(n, SET_ROW + 6, 2, 1, 1).setDataValidation(dv(['ON', 'OFF']));
  var r = SET_ROW + SETTINGS.length + 1;
  B.put(n, r, 1, [['設問の版', DEF.questionVersion, '診断サイトの data.js と同じ版のときだけ保存を受け付けます'], ['診断ロジックの版', DEF.logicVersion, 'スコアの計算方法を変えたら data.js の LOGIC_VERSION を上げます']]);
  r += 4;
  var agg = { single: '人数。割合の分母は回答者数', event: '人数。割合の分母は回答者数', budget: '人数。平均は「月間予算（円）」の列で計算（帯を選んだ人は帯の中間の目安額）', multi: '選択肢ごとの人数。割合の分母は回答者数なので合計は100%を超える', scale: '平均値（0〜10）' };
  B.head(n, r, 1, ['設問ID', '設問', '種類', '選択肢ID', '選択肢', '集計方法', '表示の条件'], '設問と選択肢');
  var rows = []; DEF.questions.forEach(function (q) {
    var cond = q.group ? '条件分岐（' + q.group + '）。聞かれなかった人は空欄' : '全員';
    if (!q.options) rows.push([q.id, q.text, '0〜10', '', '', agg.scale, cond]);
    else q.options.forEach(function (o) { rows.push([q.id, q.text, { single: '1つ選ぶ', multi: '複数選ぶ', event: '1つ選ぶ', budget: '1つ選ぶ（自由設定あり）' }[q.type], o[0], o[1], agg[q.type], cond]); });
  });
  B.body(n, r + 1, 1, rows); r += rows.length + 4;
  B.head(n, r, 1, ['カテゴリーID', 'カテゴリー', '集計方法'], '評価する10の領域');
  B.body(n, r + 1, 1, DEF.categories.map(function (c) { return [c[0], c[1], 'スコア0〜100（行動の優先度。外見の点数ではない）']; })); r += DEF.categories.length + 4;
  B.head(n, r, 1, ['期間ID', '計画の期間', '集計方法'], '計画の期間'); B.body(n, r + 1, 1, PERIODS.map(function (p) { return [p[0], p[1], '診断した日から目標日までの日数で分類']; }));
  B.widths(n, [150, 260, 330, 90, 260, 380, 260]);
}

/* ---------- 集計の土台 ---------- */
function baseCalc_(B) {
  B.put(SH.calc, 1, 1, [['=IF(' + B.setting('target') + '="初回のみ","初回","*")', '集計の対象']]);
  B.ATT = "'" + SH.calc + "'!$A$1";
  B.put(SH.calc, 2, 1, [['=' + B.count(), '集計する回答者数']]); B.N = "'" + SH.calc + "'!$A$2"; B.calcRow = 4;
}
function items_(B, axis) { return axis.map(function (x) { return [x[0], B.count(x[1])]; }); }
var BEAUTY = ['acne', 'pore', 'dry', 'red', 'hair', 'brow', 'beard', 'puffy', 'clothes', 'body', 'posture', 'smell'];

/* ---------- ③ 美容の悩み分析 ---------- */
function worrySheet_(B) {
  var n = SH.worry; B.title(n, '美容の悩み分析', '複数回答です。割合は「回答者のうち何％がその悩みを選んだか」で、合計は100%を超えます。', 12);
  B.put(n, 3, 1, [['回答者数', '=' + B.N]]); B.range(n, 3, 2, 1, 1).setNumberFormat('#,##0"人"').setFontWeight('bold');
  var groups = [['ニキビ', ['acne']], ['毛穴', ['pore']], ['髪型', ['hair']], ['眉毛', ['brow']], ['服装', ['clothes']], ['体型', ['body']]];
  B.head(n, 6, 1, ['悩み', '人数', '割合', 'いちばんの悩みに選んだ人', '気になる度の平均'], 'すべての悩み');
  var o = opts_('q8'), raw = B.calc(o.length, 2, function (i, j) { return '=' + B.count(j ? [single_('q9', o[i][0])] : [multi_('q8', o[i][0])]); });
  B.body(n, 7, 1, o.map(function (x, i) { return [x[1], '=' + raw(i, 0), '=IF(' + B.N + '=0,0,' + raw(i, 0) + '/' + B.N + ')', '=' + raw(i, 1), '=' + B.avg('q10', [single_('q9', x[0])])]; }), [null, '#,##0', '0%', '#,##0', '0.0']);
  B.rank(n, 6, 7, items_(B, axisMulti_('q8')), 10, B.N, { title: '悩みランキング TOP10', label: '悩み' });
  B.rank(n, 20, 7, items_(B, axisSingle_('q8', 'q9')), 5, B.N, { title: 'いちばん改善したい悩み TOP5', label: '悩み' });
  B.chart(n, Charts.ChartType.BAR, [B.range(n, 6, 8, 11, 1), B.range(n, 6, 10, 11, 1)], 29, 1, { title: '悩みランキング（回答者に占める割合）', w: 760, h: 380, x: { 'hAxis.format': '0%' } });
  B.widths(n, [190, 80, 80, 120, 110, 24, 50, 200, 80, 80]);
}

/* ---------- ④ 年齢別 ---------- */
function ageSheet_(B) {
  var n = SH.age, A = axisSingle_('q1'), W = A.length; B.title(n, '年齢別分析', '割合は、その年齢層の回答者を100%として計算しています。人数が少ないところは伏せて表示します。', 14);
  var stat = [['月間予算の平均（円）', 'yen', '#,##0'], ['会話への自信（0〜10）', 'q18', '0.0'], ['見た目への自信（0〜10）', 'q3', '0.0']], N = B.calc(1, W, function (i, j) { return '=' + B.count(A[j][1]); });
  B.head(n, 5, 1, ['平均'].concat(A.map(function (x) { return x[0]; })), '予算と自信');
  B.body(n, 6, 1, stat.map(function (s) { return [s[0]].concat(A.map(function (x, j) { return '=IF(' + N(0, j) + '<' + B.setting('min') + ',"―",' + B.avg(s[1], x[1]) + ')'; })); }));
  stat.forEach(function (s, i) { B.range(n, 6 + i, 2, 1, W).setNumberFormat(s[2]).setHorizontalAlignment('right'); });
  var r = 13; [['悩み', 'q8', 1], ['目標イベント', 'ev', 0], ['月間予算', null, 2], ['取り組んでいる習慣', 'q11', 1], ['会話・恋愛で苦手なこと', 'q19', 0]].forEach(function (t) {
    var x = B.cross(n, r, t[2] === 2 ? axisYen_(BANDS) : t[2] ? axisMulti_(t[1]) : axisSingle_(t[1]), A, { rowName: t[0], title: '年齢 × ' + t[0] }); if (t[1] === 'q8') { B.ageRaw = x.raw; B.ageRow = r; } r = x.next;
  });
  B.widths(n, [230, 95, 95, 95, 95, 95, 24, 230, 80, 80, 80, 80, 80]);
}

/* ---------- ⑤ 予算 ---------- */
function budgetSheet_(B) {
  var n = SH.budget, A = axisYen_(BANDS); B.title(n, '予算分析', '平均は、金額の帯を選んだ人を帯の中間の目安額（例：1,000〜3,000円なら2,000円）として計算しています。', 14);
  B.head(n, 5, 1, ['月間予算', '人数', '割合'], '予算帯ごとの人数');
  B.body(n, 6, 1, axisYen_(FINE).map(function (x) { var c = B.count(x[1]); return [x[0], '=' + c, '=IF(' + B.N + '=0,0,' + c + '/' + B.N + ')']; }), [null, '#,##0', '0%']);
  B.put(n, 13, 1, [['平均月間予算', '=' + B.avg('yen')]]); B.range(n, 13, 1, 1, 2).setFontWeight('bold').setNumberFormat('#,##0"円"');
  B.chart(n, Charts.ChartType.COLUMN, [B.range(n, 5, 1, 8, 2)], 4, 8, { title: '予算の分布（人数）', w: 520, h: 240 });
  var r = 20; r = B.cross(n, r, axisMulti_('q8'), A, { rowName: '悩み', title: '予算 × 悩み' }).next;
  r = B.cross(n, r, axisCat_('rank1'), A, { rowName: '優先順位1位', title: '予算 × 優先順位1位' }).next;
  B.cross(n, r, axisSingle_('q1'), A, { rowName: '年齢', title: '予算 × 年齢' });
  B.widths(n, [230, 95, 95, 105, 105, 105, 24, 230, 80, 80, 90, 90, 90]);
}

/* ---------- ⑥ 目標・イベント ---------- */
function eventSheet_(B) {
  var n = SH.event, E = axisSingle_('ev'), P = axisPeriod_(); B.title(n, '目標・イベント分析', '「3ヶ月プラン」などは、診断した日から目標日までの日数で分けています。', 22);
  function tbl(c, ax, t, l) { B.head(n, 5, c, [l, '人数', '割合'], t); B.body(n, 6, c, ax.map(function (x) { var k = B.count(x[1]); return [x[0], '=' + k, '=IF(' + B.N + '=0,0,' + k + '/' + B.N + ')']; }), [null, '#,##0', '0%']); }
  tbl(1, E, '目標イベントごとの人数', '目標イベント'); tbl(5, P, '計画の期間ごとの人数', '計画の期間');
  var r = 20; r = B.cross(n, r, axisMulti_('q8'), P, { rowName: '悩み', title: '計画の期間 × 悩み' }).next;
  r = B.cross(n, r, axisMulti_('q5'), P, { rowName: 'なりたい姿', title: '計画の期間 × なりたい姿' }).next;
  r = B.cross(n, r, axisMulti_('q8'), E, { rowName: '悩み', title: '目標イベント × 悩み' }).next;
  B.cross(n, r, axisCat_('rank1'), E, { rowName: '優先順位1位', title: '目標イベント × 優先順位1位' });
  B.widths(n, [240, 105, 105, 105, 170, 105, 105, 200, 105, 105, 105, 200]);
}

/* ---------- ⑦ 診断結果 ---------- */
function resultSheet_(B) {
  var n = SH.result, C = DEF.categories; B.title(n, '診断結果分析', 'スコアは行動の優先度です。外見の点数ではありません。', 16);
  B.head(n, 5, 1, ['改善項目', '1位になった人数', '1位の割合', 'TOP3に入った人数', 'TOP3の割合', 'スコアの平均'], '改善項目ごとのまとめ');
  B.body(n, 6, 1, C.map(function (c) { var a = B.count([single_('rank1', c[0])]), t = B.count([['top3.' + c[0], '1']]); return [c[1], '=' + a, '=IF(' + B.N + '=0,0,' + a + '/' + B.N + ')', '=' + t, '=IF(' + B.N + '=0,0,' + t + '/' + B.N + ')', '=' + B.avg('score.' + c[0])]; }), [null, '#,##0', '0%', '#,##0', '0%', '0.0']);
  B.rank(n, 5, 8, items_(B, axisCat_('rank1')), 10, B.N, { title: '優先順位1位ランキング', label: '改善項目' });
  /* 診断IDで1件のスコアを確認 */
  B.put(n, 18, 1, [['診断IDでスコアを確認', '']]); B.range(n, 18, 1, 1, 1).setFontWeight('bold'); B.range(n, 18, 2, 1, 4).merge().setBackground('#fff3c4'); B.put(n, 18, 6, [['← 黄色のセルに、回答データの診断IDを貼り付け']]);
  B.head(n, 19, 1, C.map(function (c) { return c[1]; }));
  B.body(n, 20, 1, [C.map(function (c) { return '=IF($B$18="","",IFERROR(INDEX(' + B.col('score.' + c[0]) + ',MATCH($B$18,' + B.col('id') + ',0)),"見つかりません"))'; })]);
  var r = 25; [['年齢', axisSingle_('q1')], ['予算', axisYen_(BANDS)], ['計画の期間', axisPeriod_()]].forEach(function (t) { r = B.cross(n, r, axisCat_('rank1'), t[1], { rowName: '優先順位1位', title: t[0] + ' × 優先順位1位' }).next; });
  B.widths(n, [230, 105, 105, 105, 105, 105, 70, 230, 100, 100, 100, 100, 100]);
}

/* ---------- ⑧ クロス集計 ---------- */
function crossSheet_(B) {
  var n = SH.cross, ALL = 'すべて'; B.title(n, 'クロス集計', '黄色のセルを選び直すと、人数・割合・ランキングが変わります。', 14);
  var F = [
    { t: '年齢', key: 'q1', o: opts_('q1') }, { t: '悩み', multi: 'q8', o: opts_('q8') }, { t: '月間予算', yen: FINE.concat([['5,000円以上', 5000, 9999999]]) }, { t: '目標イベント', key: 'ev', o: opts_('ev') },
    { t: '計画の期間', key: 'period', o: PERIODS.map(function (p) { return [p[0], p[1].replace(/（.*/, '')]; }) }, { t: '恋愛の悩み', key: 'q19', love: 1, o: opts_('q19') }, { t: '恋愛の状況', key: 'q2', o: opts_('q2') }
  ];
  /* 選択肢の一覧を _計算 に置き、選んだ名前から条件を引く */
  var lastCol = colName_(B.keys.length), allData = "'" + SH.data + "'!$A:$" + lastCol;
  F.forEach(function (f) {
    f.names = [ALL].concat(f.love ? ['あり（特にない以外）'] : []).concat((f.yen || f.o).map(function (x) { return x[f.yen ? 0 : 1]; }));
    f.tab = B.calc(f.names.length, 3, function (i, j) {
      if (j === 0) return f.names[i]; var k = i - 1 - (f.love ? 1 : 0), x = k >= 0 ? (f.yen || f.o)[k] : null;
      if (f.multi) return j === 1 ? B.keys.indexOf(x ? f.multi + '.' + x[0] : 'use') + 1 : '';
      if (f.yen) return x ? x[j] : j === 1 ? 0 : 9999999;
      if (f.love && i === 1) return j === 1 ? '*' : 1;
      return j === 1 ? (x ? x[0] + ':*' : '*') : 0;
    });
  });
  /* 1行ぶんの条件（選択セル）→ COUNTIFS に足す条件ペア */
  function conds(cells) {
    var out = []; F.forEach(function (f, i) {
      if (!cells[i]) return; var row = 'MATCH(' + cells[i] + ',' + f.tab.colRange(0) + ',0)', g = function (j) { return 'INDEX(' + f.tab.colRange(j) + ',' + row + ')'; };
      if (f.multi) out.push(['INDEX(' + allData + ',0,' + g(1) + ')', '1']);
      else if (f.yen) { out.push(['yen', '">="&' + g(1)]); out.push(['yen', '"<="&' + g(2)]); }
      else { out.push([f.key, g(1)]); if (f.love) out.push(['love_flag', '">="&' + g(2)]); }
    }); return out;
  }
  function drop(r, c, f, v) { B.put(n, r, c, [[v]]); B.range(n, r, c, 1, 1).setBackground('#fff3c4').setFontWeight('bold').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(f.names, true).setAllowInvalid(false).build()); }
  /* 上：条件を並べて比べる表 */
  B.head(n, 5, 1, F.map(function (f) { return f.t; }).concat(['人数', '全体に占める割合']), '条件を並べて比べる（6通り）');
  var P = [['12〜15歳', 'ニキビ', '1,000円未満', ALL, ALL, ALL, ALL], ['16〜18歳', '髪型', ALL, '夏休み・夏のイベント', ALL, ALL, ALL], ['19〜22歳', ALL, '5,000円以上', ALL, ALL, 'あり（特にない以外）', ALL], ['12〜15歳', '髪型', ALL, ALL, ALL, ALL, ALL], ['16〜18歳', '女子との会話', ALL, ALL, ALL, ALL, ALL], [ALL, 'ニキビ', '1,000〜3,000円', ALL, ALL, ALL, ALL]];
  P.forEach(function (p, i) {
    var r = 6 + i; p.forEach(function (v, j) { drop(r, j + 1, F[j], v); });
    var raw = B.calc(1, 1, function () { return '=' + B.count(conds(p.map(function (x, j) { return '$' + colName_(j + 1) + '$' + r; }).map(function (x) { return "'" + n + "'!" + x; }))); });
    B.body(n, r, 8, [['=' + B.mask(raw(0, 0)), '=IF(' + B.N + '=0,0,' + B.mask(raw(0, 0), raw(0, 0) + '/' + B.N) + ')']], ['#,##0', '0.0%']);
  });
  /* 下：1つの条件をくわしく見る */
  B.head(n, 15, 1, F.map(function (f) { return f.t; }), '1つの条件をくわしく見る'); F.forEach(function (f, j) { drop(16, j + 1, f, ALL); });
  var C = conds(F.map(function (f, j) { return "'" + n + "'!$" + colName_(j + 1) + '$16'; })), N = B.calc(1, 1, function () { return '=' + B.count(C); })(0, 0);
  B.head(n, 18, 1, ['当てはまる人数', '全体に占める割合', '平均月間予算', '見た目への自信', '会話への自信']);
  var G = function (x) { return '=IF(' + N + '<' + B.setting('min') + ',"―",' + x + ')'; };
  B.body(n, 19, 1, [['=' + B.mask(N), '=IF(' + B.N + '=0,0,' + B.mask(N, N + '/' + B.N) + ')', G(B.avg('yen', C)), G(B.avg('q3', C)), G(B.avg('q18', C))]], ['#,##0"人"', '0.0%', '#,##0"円"', '0.0', '0.0']); B.range(n, 19, 1, 1, 5).setFontSize(14).setFontWeight('bold');
  function add(ax) { return ax.map(function (x) { return [x[0], B.count(C.concat(x[1]))]; }); }
  var o = function (t, l) { return { title: t, label: l, mask: 1, guard: N }; };
  B.rank(n, 23, 1, add(axisMulti_('q8')), 10, N, o('この人たちの悩み', '悩み')); B.rank(n, 23, 6, add(axisCat_('rank1')), 10, N, o('最優先の改善項目', '改善項目'));
  B.rank(n, 37, 1, add(axisSingle_('ev')), 9, N, o('目標イベント', '目標イベント')); B.rank(n, 37, 6, add(axisMulti_('q12')), 8, N, o('進まない理由', '理由'));
  B.put(n, 49, 1, [['人数が下限（データ定義・設定）より少ないときは、個人が推測されないように伏せて表示します。']]); B.range(n, 49, 1, 1, 1).setFontColor(SUBC);
  B.widths(n, [130, 170, 130, 150, 130, 150, 190, 110, 120]);
}

/* ---------- ② 全体ダッシュボード ---------- */
function dashSheet_(B) {
  var n = SH.dash, s = B.need(n, 130, 14); B.title(n, '全体ダッシュボード', '回答が保存されると自動で更新されます。', 14);
  B.put(n, 3, 1, [['="集計の対象："&' + B.setting('target') + '&"（"&TEXT(' + B.N + ',"#,##0")&"件）"']]); s.getRange(3, 1).setFontColor(RED).setFontWeight('bold');
  B.widths(n, [50, 200, 80, 80, 30, 50, 200, 80, 80, 30, 110, 110, 110, 110]);
  /* 集計表（グラフの元）。下のほうに置く */
  var T = 84; B.put(n, T - 2, 1, [['グラフの元になっている集計表']]); B.range(n, T - 2, 1, 1, 1).setFontSize(14).setFontWeight('bold');
  B.rank(n, T, 1, items_(B, axisMulti_('q8')), 10, B.N, { title: '美容・悩みランキング', label: '悩み' });
  B.rank(n, T, 6, items_(B, axisCat_('rank1')), 10, B.N, { title: '最優先改善項目ランキング', label: '改善項目' });
  B.rank(n, T + 14, 1, items_(B, axisSingle_('ev')), 9, B.N, { title: '目標イベント', label: '目標イベント' });
  B.rank(n, T + 14, 6, items_(B, axisSingle_('q19').slice(0, 5)), 5, B.N, { title: '恋愛・会話の苦手ランキング', label: '苦手なこと' });
  function dist(r, c, ax, t, l) { B.head(n, r, c, [l, '人数'], t); B.body(n, r + 1, c, ax.map(function (x) { return [x[0], '=' + B.count(x[1])]; }), [null, '#,##0']); }
  dist(T, 11, axisSingle_('q1'), '年齢', '年齢'); dist(T + 14, 11, axisYen_(FINE), '予算', '月間予算');
  var D = B.col('day'), use = B.col('use') + ',1', U = T + 28;                       /* 件数の推移は再診断も含む全件 */
  B.head(n, U, 2, ['日付', '件数'], '日別（直近30日）'); B.body(n, U + 1, 2, rep_(30, function (i) { return ['=TODAY()-' + (29 - i), '=COUNTIFS(' + use + ',' + D + ',">="&B' + (U + 1 + i) + ',' + D + ',"<"&B' + (U + 1 + i) + '+1)']; }), ['m/d', '#,##0']);
  B.head(n, U, 7, ['週（月曜はじまり）', '件数'], '週別（直近12週）'); B.body(n, U + 1, 7, rep_(12, function (i) { return ['=TODAY()-WEEKDAY(TODAY(),2)+1-7*' + (11 - i), '=COUNTIFS(' + use + ',' + D + ',">="&G' + (U + 1 + i) + ',' + D + ',"<"&G' + (U + 1 + i) + '+7)']; }), ['yyyy/m/d"〜"', '#,##0']);
  B.head(n, U, 11, ['月', '件数'], '月別（直近12か月）'); B.body(n, U + 1, 11, rep_(12, function (i) { return ['=EDATE(TODAY()-DAY(TODAY())+1,-' + (11 - i) + ')', '=COUNTIFS(' + use + ',' + D + ',">="&K' + (U + 1 + i) + ',' + D + ',"<"&EDATE(K' + (U + 1 + i) + ',1))']; }), ['yyyy"年"m"月"', '#,##0']);
  /* KPI */
  var ages = B.calc(5, 2, function (i, j) { return j ? '=' + B.count(axisSingle_('q1')[i][1]) : axisSingle_('q1')[i][0]; });
  var K = [['総診断完了件数', '=COUNTIFS(' + use + ')', '#,##0"件"'], ['最多年齢層', '=IF(' + B.N + '=0,"―",INDEX(' + ages.colRange(0) + ',MATCH(MAX(' + ages.colRange(1) + '),' + ages.colRange(1) + ',0)))', '@'], ['平均月間予算', '=' + B.avg('yen'), '#,##0"円"'],
    ['最多の悩み', '=IF(B' + (T + 1) + '="","―",B' + (T + 1) + ')', '@'], ['最多の目標イベント', '=IF(B' + (T + 15) + '="","―",B' + (T + 15) + ')', '@'], ['最多の恋愛の悩み', '=IF(G' + (T + 15) + '="","―",G' + (T + 15) + ')', '@'],
    ['最優先改善項目 1位', '=IF(G' + (T + 1) + '="","―",G' + (T + 1) + ')', '@'], ['今日の診断件数', '=C' + (U + 30), '#,##0"件"'], ['初回の診断件数', '=COUNTIFS(' + use + ',' + B.col('attempt') + ',"初回")', '#,##0"件"']];
  var slot = [[1, 4], [6, 4], [11, 4]];
  K.forEach(function (k, i) {
    var r = 5 + Math.floor(i / 3) * 3, c = slot[i % 3];
    B.put(n, r, c[0], [[k[0]]]); B.range(n, r, c[0], 1, c[1]).merge().setBackground(INK).setFontColor('#c5c5bf').setFontSize(10);
    B.range(n, r + 1, c[0], 1, c[1]).merge().setNumberFormat(k[2] === '@' ? 'General' : k[2]).setBackground(INK).setFontColor('#ffffff').setFontSize(20).setFontWeight('bold').setHorizontalAlignment('left'); B.put(n, r + 1, c[0], [[k[1]]]); s.setRowHeight(r + 1, 44);
  });
  /* グラフ */
  var h = 300, L = 15, G2 = 16, CH = Charts.ChartType;
  B.chart(n, CH.LINE, [B.range(n, U, 2, 31, 2)], L, 1, { title: '診断件数の推移（直近30日）', w: 430, h: h, colors: [RED] });
  B.chart(n, CH.PIE, [B.range(n, T, 11, 6, 2)], L, 6, { title: '年齢層', w: 430, h: h, legend: 'right', colors: [INK, RED, '#8a8a84', '#f2a38f', '#d3d3cd'] });
  B.chart(n, CH.COLUMN, [B.range(n, T + 14, 11, 8, 2)], L, 11, { title: '月間予算の分布', w: 430, h: h });
  B.chart(n, CH.BAR, [B.range(n, T, 2, 11, 2)], L + G2, 1, { title: '悩みランキング（人数）', w: 430, h: h, colors: [RED] });
  B.chart(n, CH.BAR, [B.range(n, T, 7, 11, 2)], L + G2, 6, { title: '優先順位1位ランキング（人数）', w: 430, h: h });
  B.chart(n, CH.COLUMN, [B.range(n, T + 14, 2, 10, 2)], L + G2, 11, { title: '目標イベント（人数）', w: 430, h: h });

  /* 発信のヒント */
  var q = 49, M = [['ニキビの基礎知識', ['acne'], 'skin'], ['自分に合う髪型の選び方', ['hair'], 'hair'], ['眉毛の整え方', ['brow'], 'brow'], ['学生向けファッション', ['clothes'], 'fashion'], ['女子との会話', ['talk'], 'talk'], ['垢抜け習慣・自信のつけ方', ['conf'], 'habit']];
  var ageN = axisSingle_('q1'), qi = opts_('q8').map(function (x) { return x[0]; });
  var need = B.calc(M.length, 9, function (i, j) {                                    /* 名前・悩み率・TOP3率・需要指数・年齢ごとの割合 */
    var me = B.calcRow + i; if (j === 0) return M[i][0]; if (j === 1) return '=IF(' + B.N + '=0,0,' + B.count([multi_('q8', M[i][1][0])]) + '/' + B.N + ')'; if (j === 2) return '=IF(' + B.N + '=0,0,' + B.count([['top3.' + M[i][2], '1']]) + '/' + B.N + ')';
    if (j === 3) return '=ROUND(100*(0.6*B' + me + '+0.4*C' + me + '),0)+' + (M.length - i) + '/1000000';
    var a = j - 4, x = B.ageRaw(qi.indexOf(M[i][1][0]) + 1, a), t = B.ageRaw(0, a); return '=IF(OR(' + t + '<' + B.setting('min') + ',' + x + '<' + B.setting('min') + '),0,' + x + '/' + t + ')';
  }), r0 = B.calcRow - M.length - 1, ageHead = B.calc(1, 5, function (i, j) { return ageN[j][0]; });
  B.head(n, q, 1, ['順位', '無料コンテンツの候補', '悩む人', 'TOP3', '', '需要', '特に多い年齢層', '', ''], '次に作る投稿の優先順位');
  B.body(n, q + 1, 1, rep_(M.length, function (i) {
    var L = 'LARGE(' + need.colRange(3) + ',' + (i + 1) + ')', m = 'MATCH(' + L + ',' + need.colRange(3) + ',0)', g = function (j) { return 'INDEX(' + need.colRange(j) + ',' + m + ')'; };
    var ar = "INDEX('" + SH.calc + "'!$E$" + r0 + ':$I$' + (r0 + M.length - 1) + ',' + m + ',0)', hd = "'" + SH.calc + "'!$A$" + (B.calcRow - 2) + ':$E$' + (B.calcRow - 2);
    return [i + 1, '=' + g(0), '=' + g(1), '=' + g(2), '', '=INT(' + L + ')', '=IF(MAX(' + ar + ')=0,"人数が少なく未判定",INDEX(' + hd + ',MATCH(MAX(' + ar + '),' + ar + ',0)))', '', ''];
  }), [null, null, '0%', '0%', null, '0', null]);
  B.put(n, q + 8, 1, [['需要＝悩みに選んだ人の割合×0.6＋診断のTOP3に入った割合×0.4（0〜100）。順番を決めるための目安です。']]); B.range(n, q + 8, 1, 1, 1).setFontColor(SUBC);
  var YS = axisYen_([['3,000円未満', 0, 2999], ['3,000〜5,000円', 3000, 4999], ['5,000円以上', 5000, 9999999]]), y = B.calc(3, 1, function (i) { return '=IF(' + B.N + '=0,0,' + B.count(YS[i][1]) + '/' + B.N + ')'; });
  B.head(n, q, 11, ['予算', '割合', '', ''], '商品・企画の方向');
  B.body(n, q + 1, 11, YS.map(function (x, i) { return [x[0], '=' + y(i, 0), '', '']; }), [null, '0%']);
  B.put(n, q + 5, 11, [['=IF(' + B.N + '<30,"回答が30件をこえると、方向の目安を表示します。",IF(' + y(0, 0) + '>=0.5,"半数以上が月3,000円未満。低価格・0円でできる情報を優先。",IF(' + y(2, 0) + '>=0.4,"月5,000円以上が4割以上。美容室・服の企画も検討できる。","予算が分かれている。価格帯別に内容を分けるのが合う。")))']]);
  B.range(n, q + 5, 11, 3, 4).merge().setWrap(true).setVerticalAlignment('top').setFontWeight('bold').setFontColor(RED);
  /* 年齢×悩み（年齢別分析と同じ値を表示） */
  B.head(n, 61, 1, ['', '悩み', ageN[0][0], ageN[1][0], '', '', '', '', '', '', '', '', '', ''].slice(0, 2), '年齢 × 悩み（割合）');
  var cs = [3, 4, 7, 8, 9]; ageN.forEach(function (a, j) { B.head(n, 61, cs[j], [a[0]]); });
  opts_('q8').forEach(function (o, i) { B.body(n, 62 + i, 1, [['', o[1]]]); cs.forEach(function (c, j) { B.put(n, 62 + i, c, [["='" + SH.age + "'!" + colName_(2 + j) + (B.ageRow + 2 + i)]]); }); });
  cs.forEach(function (c) { B.range(n, 62, c, 15, 1).setNumberFormat('0%').setHorizontalAlignment('right'); B.heat(n, 62, c, 15, 1); });
  s.setFrozenRows(3);
}
function rep_(n, fn) { var r = []; for (var i = 0; i < n; i++) r.push(fn(i)); return r; }
