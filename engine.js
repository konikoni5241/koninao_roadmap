/* =========================================================
   engine.js ― 日付計算・条件分岐・優先度スコア・予算配分・ロードマップ生成
   画面には依存しません（計算方法の説明は docs/診断ロジック.md）
   ========================================================= */
(function (g) {
  'use strict';
  var node = typeof module !== 'undefined' && typeof window === 'undefined';
  var D = node ? require('./data.js') : g.APP_DATA;
  var K = node ? require('./tasks.js') : g.APP_TASKS;
  var CFG = (g.APP_CONFIG) || {};
  var BASE = CFG.baseDates || { newterm: ['04-08', '09-01'], summer: ['07-20'] };

  /* ==================== 日付（すべて日本時間の「日」で計算） ==================== */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today(nowMs) { return new Date((nowMs == null ? Date.now() : nowMs) + 9 * 3600e3).toISOString().slice(0, 10); }
  function toNum(s) { var p = s.split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5); }
  function toStr(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
  function valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s)) && toStr(toNum(s)) === s; }
  function addDays(s, n) { return toStr(toNum(s) + n); }
  function diff(a, b) { return toNum(b) - toNum(a); }
  function addMonths(s, m) {
    var p = s.split('-').map(Number), t = p[1] - 1 + m, y = p[0] + Math.floor(t / 12), mo = ((t % 12) + 12) % 12;
    var last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    return y + '-' + pad(mo + 1) + '-' + pad(Math.min(p[2], last));
  }
  function nextOf(list, from) { /* from より後で最初に来る 月-日 */
    var y = +from.slice(0, 4), best = null;
    for (var i = 0; i < 2; i++) list.forEach(function (md) { var d = (y + i) + '-' + md; if (d > from && (!best || d < best)) best = d; });
    return best;
  }
  function eventDate(ev, t) {
    switch (ev) {
      case 'valentine': return nextOf(['02-14'], t);
      case 'xmas': return nextOf(['12-25'], t);
      case 'newterm': return nextOf(BASE.newterm, t);
      case 'summer': return nextOf(BASE.summer, t);
      case 'm1': return addMonths(t, 1);
      case 'm3': return addMonths(t, 3);
      case 'm6': return addMonths(t, 6);
      case 'y1': return addMonths(t, 12);
    }
    return null;
  }
  /* 直前（14日以内）のイベントは「今回」か「次の年」かを選んでもらう */
  function eventChoices(ev, t) {
    var d = eventDate(ev, t); if (!d) return [];
    if (['valentine', 'xmas', 'newterm', 'summer'].indexOf(ev) >= 0 && diff(t, d) <= 14) return [d, addMonths(d, 12)];
    return [d];
  }
  var MAX_DAYS = 730;
  function clampTarget(s, t) { if (!valid(s) || diff(t, s) < 1) return addDays(t, 1); return diff(t, s) > MAX_DAYS ? addDays(t, MAX_DAYS) : s; }
  function periodBand(days) { return days <= 7 ? 'p1' : days <= 45 ? 'p2' : days <= 135 ? 'p3' : days <= 270 ? 'p4' : 'p5'; }

  /* ==================== 設問の条件分岐 ==================== */
  var QMAP = {}; D.QUESTIONS.forEach(function (q) { QMAP[q.id] = q; });
  function has(a, q, v) { return Array.isArray(a[q]) && a[q].indexOf(v) >= 0; }
  function topConcern(a) { return a.q8 && a.q8.length === 1 ? a.q8[0] : a.q9; }
  function topGoal(a) { return a.q5 && a.q5.length === 1 ? a.q5[0] : a.q6; }
  function activeGroups(a) {
    return Object.keys(D.GROUPS).filter(function (id) {
      var G = D.GROUPS[id];
      return G.concerns.some(function (c) { return has(a, 'q8', c); }) || G.goals.indexOf(topGoal(a)) >= 0;
    });
  }
  function groupIsMain(a, id) { var G = D.GROUPS[id]; return G.concerns.indexOf(topConcern(a)) >= 0 || G.goals.indexOf(topGoal(a)) >= 0; }
  function visibleQ(a, q) {
    if (q.from) return (a[q.from] || []).length > 1;          /* 1つしか選んでいなければ聞かない */
    if (q.group) {
      var gs = activeGroups(a);
      if (gs.indexOf(q.group) < 0) return false;
      if (q.need) { var n = [].concat(q.need); if (!n.some(function (c) { return has(a, 'q8', c); })) return false; }
      /* 悩みが3分野以上あるときは、いちばんの悩み以外は core だけ聞く */
      return !!q.core || gs.length <= 2 || groupIsMain(a, q.group);
    }
    return true;
  }
  function pages(a) {
    return D.PAGES.map(function (p) {
      var qs = p.group ? D.QUESTIONS.filter(function (q) { return q.group === p.group; }).map(function (q) { return q.id; }) : p.qs;
      qs = qs.filter(function (id) { return visibleQ(a, QMAP[id]); });
      return { step: p.step, sub: p.sub, title: p.title || (p.group && D.GROUPS[p.group].title), group: p.group, qs: qs };
    }).filter(function (p) { return p.qs.length; });
  }
  function optionsOf(a, q) {
    if (!q.from) return q.options;
    return QMAP[q.from].options.filter(function (o) { return has(a, q.from, o.id); });
  }
  /* 途中で回答を変えたとき、合わなくなった回答を消す */
  function normalize(a) {
    var r = {}, k; for (k in a) r[k] = Array.isArray(a[k]) ? a[k].slice() : a[k];
    if (r.q5 && r.q6 && r.q5.indexOf(r.q6) < 0) delete r.q6;
    if (r.q8 && r.q9 && r.q8.indexOf(r.q9) < 0) delete r.q9;
    D.QUESTIONS.forEach(function (q) { if (!visibleQ(r, q)) delete r[q.id]; });
    if (r.q5 && r.q5.length === 1) r.q6 = r.q5[0];
    if (r.q8 && r.q8.length === 1) r.q9 = r.q8[0];
    return r;
  }
  function answered(a, id) {
    var v = a[id];
    if (id === 'ev') return !!v && valid(a.target);
    if (id === 'q14') return !!v && (v !== 'free' || (typeof a.yen === 'number' && a.yen >= 0));
    return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null;
  }
  function label(qid, oid) { var q = QMAP[qid]; if (q.from) q = QMAP[q.from]; var o = q.options.filter(function (x) { return x.id === oid; })[0]; return o ? o.label : ''; }

  /* ==================== 回答から作る前提条件 ==================== */
  function pick(qid, id) { return QMAP[qid].options.filter(function (x) { return x.id === id; })[0]; }
  function yenOf(a) { if (a.q14 === 'free') return Math.max(0, Math.min(300000, Math.round(a.yen || 0))); var o = pick('q14', a.q14); return o ? o.yen : 0; }
  function minOf(a) { var o = pick('q15', a.q15); return o ? o.min : 10; }
  function freqOf(a) { var o = pick('q16', a.q16); return o ? o.days : 7; }
  function context(a, start) {
    var c = { a: a, start: start, target: a.target, days: Math.max(1, diff(start, a.target)), yen: yenOf(a), T: minOf(a), F: freqOf(a) };
    c.con = function (id) { return has(a, 'q8', id); };
    c.goal = function (id) { return has(a, 'q5', id); };
    c.minor = a.q1 === 'a1' || a.q1 === 'a2';
    c.rule = has(a, 'q17', 'school') || a.hr5 === 'strict';
    c.famRule = has(a, 'q17', 'home');
    c.waxBan = a.hr5 === 'strict' || (has(a, 'q17', 'school') && !a.hr5 && c.minor);
    c.browBan = c.minor && has(a, 'q17', 'school') && a.br1 !== 'reg' && a.br1 !== 'some';
    c.inflamed = a.sk4 === 'pain';
    c.long = a.sk2 === 'y1' || a.sk2 === 'y1p';
    c.derm = (c.inflamed || c.long) && a.sk5 !== 'now';
    c.crush = a.q2 === 'crush' || a.q2 === 'interest';
    c.dateAim = a.q7 === 'date' || a.q19 === 'ask' || has(a, 'lv1', 'ask') || (c.goal('approach') && a.q2 !== 'self');
    c.dm = a.q19 === 'dm' || has(a, 'lv1', 'dm');
    c.shortSleep = a.q13a === 's5' || (c.minor && a.q13a === 's6');
    c.con0skin = !(c.con('acne') || c.con('pore') || c.con('dry') || c.con('red') || c.goal('skin') || c.goal('total') || c.goal('clean') || c.goal('face'));
    return c;
  }

  /* ==================== 優先度スコア ==================== */
  var W = { need: 28, worry: 26, ideal: 18, period: 8, budget: 7, time: 7, ease: 6 };   /* 合計100 */
  /* 悩み → 領域（1=直接関係する） */
  var CONCERN = { acne: { skin: 1 }, pore: { skin: .9 }, dry: { skin: .9 }, red: { skin: .95 }, hair: { hair: 1 }, brow: { brow: 1 }, beard: { clean: 1 }, puffy: { posture: .7, habit: .45, body: .3 },
    clothes: { fashion: 1 }, body: { body: 1 }, posture: { posture: 1 }, smell: { clean: 1 }, talk: { talk: 1, love: .45 }, conf: { habit: 1, posture: .3, talk: .2 }, other: {} };
  /* いちばん苦手なこと → 領域 */
  var TROUBLE = { start: { talk: .7 }, keep: { talk: .7 }, dm: { talk: .65 }, ask: { love: .75, talk: .3 }, conf: { habit: .65 }, none: {} };
  /* 目標 → 領域 */
  var GOAL = { skin: { skin: 1 }, clean: { clean: 1, hair: .6, brow: .55, skin: .5, fashion: .3 }, hair: { hair: 1 }, face: { brow: .95, hair: .7, posture: .7, skin: .6 }, style: { fashion: 1, hair: .5 },
    body: { body: 1, posture: .85 }, talk: { talk: 1, posture: .35 }, approach: { love: 1, talk: .8, clean: .3 }, conf: { habit: 1, posture: .5, hair: .3 },
    total: { hair: .85, clean: .85, brow: .75, skin: .75, fashion: .75, posture: .5, body: .45, habit: .4 } };
  /* 目標の日の状態 → 領域 */
  var STATE = { talk: { talk: .9, love: .7, clean: .3 }, date: { love: 1, talk: .8, fashion: .4, clean: .3 }, noticed: { hair: .9, brow: .7, fashion: .7, clean: .5 }, photo: { hair: .7, posture: .9, brow: .6, skin: .5 },
    mystyle: { hair: .95, fashion: .95 }, conf: { habit: .9, posture: .5 }, other: {} };
  /* 目標までの日数ごとの「変化の作りやすさ」：7・30・90・180・365日 */
  var PERIOD = { skin: [.3, .5, .85, 1, 1], hair: [1, 1, .95, .85, .8], brow: [.9, 1, .9, .8, .75], clean: [1, 1, .9, .8, .8], fashion: [.7, .9, 1, .95, .9],
    body: [.1, .3, .7, 1, 1], posture: [.6, .75, .9, .95, .9], talk: [.45, .65, .9, 1, 1], love: [.3, .5, .8, 1, 1], habit: [.4, .6, .85, 1, 1] };
  /* free=0円でできる割合 cost=十分に取り組める月額の目安 min=1日の目安分 ease=始めやすさ */
  var FIT = { skin: { free: .5, cost: 1500, min: 6, ease: .8 }, hair: { free: .7, cost: 3000, min: 7, ease: .8 }, brow: { free: .6, cost: 1000, min: 3, ease: .75 }, clean: { free: .85, cost: 800, min: 4, ease: .95 },
    fashion: { free: .4, cost: 4000, min: 6, ease: .65 }, body: { free: .95, cost: 1500, min: 18, ease: .5 }, posture: { free: 1, cost: 1, min: 4, ease: .85 }, talk: { free: 1, cost: 1, min: 6, ease: .55 },
    love: { free: .9, cost: 2000, min: 6, ease: .4 }, habit: { free: 1, cost: 1, min: 3, ease: .75 } };
  function cl(x) { return Math.max(0, Math.min(1, x)); }
  function interp(arr, d) {
    var x = [7, 30, 90, 180, 365]; if (d <= x[0]) return arr[0];
    for (var i = 1; i < 5; i++) if (d <= x[i]) return arr[i - 1] + (arr[i] - arr[i - 1]) * (d - x[i - 1]) / (x[i] - x[i - 1]);
    return arr[4];
  }

  /* 現在の改善必要度（0〜1）と、その根拠になる文 */
  function needs(c) {
    var a = c.a, r = {}, v, t;
    function hb(x) { return has(a, 'q11', x); }
    function set(k, v, txt) { r[k] = { v: cl(v), txt: txt }; }
    /* 肌 */
    v = a.sk3 ? { none: .85, wash: .7, some: .5, daily: .25 }[a.sk3] : hb('skin') ? .25 : .55;
    t = a.sk3 ? { none: 'まだスキンケアをしておらず、洗顔と保湿から土台を作れます', wash: '今は洗顔だけなので、保湿を足す余地があります', some: '保湿がときどきなので、毎日の形にすると安定しやすいです', daily: '洗顔と保湿はもうできているので、見直しが中心です' }[a.sk3]
      : hb('skin') ? '洗顔・保湿はすでに習慣になっています' : 'スキンケアがまだ習慣になっていません';
    if (a.sk4 === 'pain') { v += .15; t = c.a.sk5 === 'now' ? '痛みや腫れがあるので、通っている皮膚科の指示を優先しましょう' : '痛みや腫れがあるので、自己流より先に皮膚科への相談が大切です'; } else if (a.sk4 === 'mild') v += .05;
    if (c.long) v += .05; if (c.con0skin) v *= .7; set('skin', v, t);
    /* 髪 */
    if (a.hr2) {
      v = { no: .6, some: .5, fail: .55, yes: .2 }[a.hr2] + { no: .2, vague: .1, yes: 0 }[a.hr3 || 'vague'] + { m1: 0, m2: .03, m3: .12, home: .15 }[a.hr1 || 'm2'];
      t = { no: '今はヘアセットをしておらず、', some: 'ヘアセットはときどきで、', fail: 'セットが思うように決まらず、', yes: 'セットには慣れていて、' }[a.hr2] + { no: '似合う髪型もまだはっきりしていません', vague: '似合う髪型はなんとなくの段階です', yes: '似合う髪型はわかっています' }[a.hr3 || 'vague'];
    } else { v = hb('hair') ? .3 : .55; t = hb('hair') ? 'ヘアセットにはすでに取り組んでいます' : 'ヘアセットがまだ習慣になっていません'; }
    set('hair', v, t);
    /* 眉 */
    if (a.br1) { v = { never: .85, fail: .75, some: .5, reg: .2 }[a.br1] + (a.br2 === 'tweezer' ? .05 : 0); t = { never: '眉毛はまだ整えたことがなく、少しの手入れでも変化が出やすい部分です', fail: '前に失敗しているので、削りすぎない整え方から始めるのが合っています', some: '眉の手入れがときどきなので、整える日を決めると保ちやすいです', reg: '眉はもう定期的に整えられています' }[a.br1]; }
    else { v = hb('brow') ? .25 : .55; t = hb('brow') ? '眉の手入れにはすでに取り組んでいます' : '眉の手入れがまだ習慣になっていません'; }
    set('brow', v, t);
    /* 清潔感 */
    v = { good: .2, mid: .55, bad: .85 }[a.q13c || 'mid']; t = { good: '基本の身だしなみはできています', mid: '歯みがき・入浴・爪などがたまに抜けることがあります', bad: '歯みがき・入浴・爪などが抜けやすく、ここを整えると全体の土台になります' }[a.q13c || 'mid'];
    if (c.con('beard')) { v += a.be1 === 'none' || a.be1 === 'sore' ? .3 : .2; t = a.be1 === 'sore' ? 'ヒゲを剃ると肌が荒れやすいので、剃り方から見直せます' : 'ヒゲ・ムダ毛の手入れに見直せる部分があります'; }
    if (c.con('smell')) { v += .25; if (!c.con('beard')) t = 'においが気になっているので、原因を1つずつ減らしていけます'; }
    set('clean', v, t);
    /* 服 */
    if (a.fa2) {
      v = { no: .65, vague: .5, yes: .25 }[a.fa2] + { match: .15, size: .12, buy: .15, few: .15, none: 0 }[a.fa3 || 'none'] + { sporty: .08, family: .1, simple: 0, trend: -.1 }[a.fa1 || 'simple'];
      t = { no: '似合う服がまだわからず、', vague: '似合う服はなんとなくの段階で、', yes: '似合う服はわかっていて、' }[a.fa2] + { match: '合わせ方で迷っています', size: 'サイズ感で迷っています', buy: '何を買うかで迷っています', few: '手持ちの服が少なめです', none: '大きな困りごとはありません' }[a.fa3 || 'none'];
    } else { v = hb('fashion') ? .3 : .5; t = hb('fashion') ? 'ファッションにはすでに取り組んでいます' : '服装の見直しはこれからです'; }
    set('fashion', v, t);
    /* 体 */
    v = { none: .7, w1: .45, w3: .2 }[a.q13b || 'none']; if (a.bo1) v = (v + { none: .8, pe: .6, club: .25, self: .25 }[a.bo1]) / 2; else if (hb('train')) v -= .1;
    set('body', v, v > .55 ? '体を動かす習慣がまだ少なめです' : v > .35 ? '運動は少しできているので、回数を安定させる段階です' : '運動習慣はすでにあります');
    /* 姿勢 */
    v = .32 + (a.q13b === 'none' ? .1 : 0) + (c.con('posture') ? .4 : 0) + (c.con('puffy') ? .22 : 0);
    set('posture', v, c.con('posture') ? '姿勢が気になっていて、短い時間でも直す練習ができます' : c.con('puffy') ? 'むくみは睡眠や姿勢など、毎日の過ごし方から見直せます' : '姿勢と表情は、お金をかけずに印象を整えられる部分です');
    /* 会話 */
    var tc = a.q18 == null ? 5 : a.q18, lv = (a.lv1 || []).filter(function (x) { return x !== 'none'; }).length;
    v = .1 + (10 - tc) / 10 * .65 + lv * .07 + (hb('talk') ? -.08 : 0);
    set('talk', v, tc <= 3 ? '話すことへの自信が' + tc + '/10なので、あいさつなど小さい段階から慣れていけます' : tc <= 6 ? '会話の自信は' + tc + '/10で、あと一歩のばせる段階です' : '会話への自信は' + tc + '/10あり、土台ができています');
    /* 恋愛 */
    v = .25 + (c.crush ? .15 : a.q2 === 'want' ? .1 : 0) + (a.q19 === 'ask' ? .25 : 0) + (has(a, 'lv1', 'ask') ? .12 : 0) + ({ nomeet: .1, hello: .15, chat: .1, close: .2 }[a.lv2] || 0);
    set('love', v, a.lv2 === 'nomeet' ? 'まずは自然に話せる場面を作る段階です' : a.lv2 === 'close' ? '仲の良さはできているので、誘い方を準備する段階です' : a.q19 === 'ask' ? '誘うことが苦手なので、断りやすい誘い方から準備できます' : '相手との距離に合わせて、1段ずつ進められます');
    /* 自信・継続 */
    var sc = a.q3 == null ? 5 : a.q3;
    v = .1 + (10 - sc) / 10 * .4 + (has(a, 'q12', 'keep') ? .22 : 0) + (a.q4 === 'none' || a.q4 === 'unsure' ? .1 : 0) + (a.q13a === 's5' ? .12 : 0) + (a.q19 === 'conf' ? .08 : 0);
    set('habit', v, has(a, 'q12', 'keep') ? '続けることが難しいと感じているので、量をしぼるのが近道です' : a.q13a === 's5' ? '睡眠が短めなので、生活の土台から整えられます' : sc <= 4 ? '自信が' + sc + '/10なので、小さな「できた」を増やすのが合っています' : '自分磨きを続ける力を、少しずつ伸ばせます');
    return r;
  }

  function scoreAll(c) {
    var a = c.a, N = needs(c), top = topConcern(a), tg = topGoal(a), sev = a.q10 == null ? 5 : a.q10;
    var out = D.CATEGORIES.map(function (C, i) {
      var k = C.id, w = 0, wTxt = '', gl = 0, gTxt = '';
      (a.q8 || []).forEach(function (x) {
        var m = (CONCERN[x] || {})[k]; if (!m) return;
        var val = m * (x === top ? .55 + .045 * sev : .55);
        if (val > w) { w = val; wTxt = x === top ? 'いちばん改善したい悩みに「' + label('q8', x) + '」を選び、気になる度は' + sev + '/10でした' : '「' + label('q8', x) + '」が気になると答えています'; }
      });
      var tr = (TROUBLE[a.q19] || {})[k];
      if (tr && tr > w) { w = tr; wTxt = '苦手なことに「' + label('q19', a.q19) + '」を選んでいます'; }
      (a.q5 || []).forEach(function (x) {
        var m = (GOAL[x] || {})[k]; if (!m) return; var val = m * (x === tg ? 1 : .6);
        if (val > gl) { gl = val; gTxt = (x === tg ? '最優先の目標「' : '目標「') + label('q5', x) + '」につながります'; }
      });
      var st = (STATE[a.q7] || {})[k];
      if (st) { if (st * .7 > gl) { gl = st * .7; gTxt = 'なりたい状態「' + label('q7', a.q7) + '」につながります'; } else gl = cl(gl + .1); }
      if (a.q2 === 'self' && k === 'love') { gl *= .5; w *= .5; }   /* 恋愛より自分磨きを優先したい人 */

      var f = FIT[k], B = f.free + (1 - f.free) * cl(c.yen / f.cost);
      var Tm = c.T < f.min * .5 ? c.T / f.min * .8 : cl(.35 + .65 * c.T / f.min);
      if ((k === 'skin' || k === 'body' || k === 'habit') && c.F <= 2) Tm *= .8;   /* 回数が必要な領域 */
      var E = f.ease;
      if ((k === 'hair' && c.waxBan) || (k === 'brow' && c.browBan)) E -= .25;
      if (a.q20 === 'easy' && E < .7) E -= .15; if (a.q20 === 'serious') E += .1;
      if (k === 'body' && has(a, 'q17', 'club')) E -= .1;
      var part = { need: N[k].v, worry: cl(w), ideal: cl(gl), period: interp(PERIOD[k], c.days), budget: B, time: Tm, ease: cl(E) }, s = 0;
      for (var p in W) s += W[p] * part[p];
      /* 本人が悩んでも目指してもいない領域は、根拠がないので上位にしない */
      var capped = false;
      if (part.worry === 0 && part.ideal < .3) { s = Math.min(s * .7, 39); capped = true; }
      else if (part.worry === 0 && part.ideal < .5) s = Math.min(s, 59);
      return { id: k, label: C.label, idx: i, score: Math.max(0, Math.min(100, Math.round(s))), part: part, capped: capped, needTxt: N[k].txt, worryTxt: wTxt, goalTxt: gTxt };
    });
    /* 同点のとき：悩みの強さ → 目標との関連 → 期間との相性 → 決まった順 */
    out.sort(function (x, y) { return y.score - x.score || y.part.worry - x.part.worry || y.part.ideal - x.part.ideal || y.part.period - x.part.period || x.idx - y.idx; });
    /* 痛みのある肌トラブルは、相談を後回しにしないよう3位以内に入れる */
    if (c.inflamed) {
      var pos = out.map(function (x) { return x.id; }).indexOf('skin');
      if (pos > 2) { var sk = out.splice(pos, 1)[0]; sk.score = Math.max(sk.score, out[2].score); sk.raised = true; out.splice(2, 0, sk); }
    }
    return out;
  }
  function reason(s, c) {
    var L = [s.needTxt + '。'];
    if (s.worryTxt) L.push(s.worryTxt + '。');
    if (s.goalTxt) L.push(s.goalTxt + '。');
    if (s.raised) L.push('肌の痛みは後回しにしないほうがいいので、3位以内に入れています。');
    if (s.part.period >= .85) L.push('残り' + c.days + '日で変化を作りやすい領域です。');
    else if (s.part.period < .6) L.push('残り' + c.days + '日では大きな変化を急がず、始めることを目標にします。');
    if (c.yen === 0 && s.part.budget >= .7) L.push('お金をかけなくても始められます。');
    else if (c.yen === 0) L.push('月0円なので、家にあるものでできることにしぼっています。');
    return L.join('');
  }

  /* ==================== 予算配分（月ごとに積み立てて、残高を超えない） ==================== */
  function planBudget(c, ranked, focus) {
    var months = Math.max(1, Math.round(c.days / 30.44)), order = {}, buys = [], state = {}, bal = 0, clothes = 0;
    focus.forEach(function (s, i) { order[s.id] = i; });   /* 計画で取り組む領域にだけお金を使う */
    var clothLim = { b0: 0, b2: 2000, b5: 5000 }[c.a.fa4];
    var cand = K.items.filter(function (it) { return order[it.cat] !== undefined && it.when(c) && it.yen <= c.yen * months; })
      .map(function (it) { return { it: it, k: order[it.cat] + (it.rank - 1) * 1.5 }; }).sort(function (x, y) { return x.k - y.k; });
    function buy(it, m, again) { bal -= it.yen; state[it.id] = m; if (it.cat === 'fashion') clothes += it.yen; buys.push({ m: m, id: it.id, cat: it.cat, name: it.name, yen: it.yen, need: it.need, again: !!again }); }
    for (var m = 0; m < months && c.yen > 0; m++) {
      bal += c.yen;
      /* 1. 続けるために必要な買い足しを先に確保 */
      cand.forEach(function (x) { var it = x.it, s = state[it.id]; if (s !== undefined && it.every && m - s >= it.every && it.yen <= bal) buy(it, m, true); });
      /* 2. 優先順位の高いものから新しく買う */
      for (var i = 0; i < cand.length; i++) {
        var it = cand[i].it; if (state[it.id] !== undefined || Math.min(it.from || 0, Math.max(0, months - 2)) > m) continue;   /* from：まず手持ちを確認してから買うもの */
        if (it.cat === 'fashion' && clothLim !== undefined && clothes + it.yen > clothLim * (m + 1)) continue;
        if (it.yen <= bal) buy(it, m);
        else if (cand[i].k < 2 && it.yen <= bal + c.yen * Math.min(2, months - 1 - m)) break;   /* 上位の項目は最大2ヶ月まで貯めて待つ */
      }
    }
    var by = {}, sum = 0; buys.forEach(function (b) { by[b.cat] = (by[b.cat] || 0) + b.yen; sum += b.yen; });
    c.buy = {}; buys.forEach(function (b) { if (c.buy[b.id] === undefined) c.buy[b.id] = b.m; });
    if (c.buy.cutlow !== undefined) c.buy.cut = c.buy.cutlow;
    return { months: months, monthly: c.yen, total: c.yen * months, spend: sum, rest: c.yen * months - sum, buys: buys,
      byCat: ranked.filter(function (s) { return by[s.id]; }).map(function (s) { return { id: s.id, label: s.label, yen: by[s.id] }; }) };
  }

  /* ==================== ロードマップ ==================== */
  function buildStages(c) {
    var d = c.days, s = [], i;
    function add(from, to, label, kind) { if (to >= from) s.push({ from: from, to: to, label: label, kind: kind, start: addDays(c.start, from), end: addDays(c.start, to) }); }
    if (d <= 7) {                                   /* 直前プラン：日ごと */
      add(0, 0, '今日', 'first'); if (d >= 3) add(1, d - 2, d === 3 ? '明日' : '明日から準備の' + (d - 2) + '日間', 'mid'); if (d >= 2) add(d - 1, d - 1, '前日', 'last'); add(d, d, '当日', 'day');
      return s;
    }
    add(0, 6, '最初の7日', 'first');
    if (d <= 45) {                                  /* 短期プラン：週ごと（最後の週は3日以下にしない） */
      var f = 7, wk = 2;
      while (f <= d) { var t = Math.min(d, f + 6); if (d - t <= 3) t = d; add(f, t, wk + '週目', t === d ? 'last' : 'mid'); f = t + 1; wk++; }
      return s;
    }
    var n = Math.max(2, Math.round(d / 30.44));     /* それ以上：月ごと */
    for (i = 0; i < n; i++) add(i === 0 ? 7 : Math.round(i * d / n), i === n - 1 ? d : Math.round((i + 1) * d / n) - 1, (i + 1) + 'ヶ月目', i === n - 1 ? 'last' : 'mid');
    return s;
  }
  function eligible(t, c) {
    if (t.when && !t.when(c)) return false;
    if (t.minDays && c.days < t.minDays) return false;
    if (t.needs && c.buy[t.needs] === undefined) return false;
    if (t.without && c.buy[t.without] !== undefined) return false;
    return true;
  }
  function perWeek(t, c) { return t.kind === 'weekly' ? 1 : t.every ? 7 : c.F; }
  function freqLabel(t, c) {
    if (t.kind === 'daily') return t.every || c.F === 7 ? '毎日' : c.a.q16 === 'd4' ? '週3〜4日' : c.a.q16 === 'we' ? '週末' : 'できる日に';
    return { weekly: '週1回', once: '期間中に1回', out: '外出・予約', final: '仕上げ', now: 'すぐできる' }[t.kind];
  }
  function pack(t, c) { return { id: t.id, cat: t.cat, title: t.title, how: t.how, min: t.min, kind: t.kind, freq: freqLabel(t, c) }; }

  function plan(answers, start) {
    var a = normalize(answers), c = context(a, start), ranked = scoreAll(c), i;
    function rankOf(cat) { for (var j = 0; j < ranked.length; j++) if (ranked[j].id === cat) return j; return 9; }

    /* 同時に取り組む領域の数：使える時間・意欲・期間で変える */
    var focusN = c.T <= 5 ? 2 : c.T <= 15 ? 3 : c.T <= 30 ? 4 : 5;
    if (a.q20 === 'easy' && focusN > 2) focusN--;
    if (c.days <= 14) focusN = Math.min(focusN, 3); else if (c.days >= 150 && focusN < 5) focusN++;
    var focus = ranked.slice(0, focusN).filter(function (s, i) { return i === 0 || !s.capped; });
    var budget = planBudget(c, ranked, focus);
    var pool = {}, credit = {}, visits = {}, active = [];
    focus.forEach(function (s) {
      credit[s.id] = 0; visits[s.id] = 0;
      pool[s.id] = K.tasks.filter(function (t) { return t.cat === s.id && t.kind !== 'now' && t.kind !== 'final' && eligible(t, c); })
        .sort(function (x, y) { return (y.first ? 1 : 0) - (x.first ? 1 : 0) || x.phase - y.phase; });
    });
    /* 1区切りで新しく足す行動の数 */
    var addN = c.T <= 5 ? 1 : c.T <= 15 ? 2 : c.T <= 30 ? 3 : c.T <= 60 ? 4 : 5;
    if (a.q20 === 'easy') addN = Math.max(1, addN - 1); if (a.q20 === 'serious' && c.T >= 10) addN++;

    function dayMin() { return active.reduce(function (n, t) { return n + (t.kind === 'daily' ? t.min : 0); }, 0); }
    /* 習慣を追加。1日の時間を超えるなら、基本習慣(core)以外で優先順位の低いものと入れ替える */
    function tryDaily(t) {
      if (t.min > c.T) return false;
      var keep = active.slice();
      while (dayMin() + t.min > c.T) {
        var j = -1;
        active.forEach(function (x, q) { if (x.kind === 'daily' && !x.core && (j < 0 || rankOf(x.cat) >= rankOf(active[j].cat))) j = q; });
        if (j < 0 && t.core) active.forEach(function (x, q) { if (x.kind === 'daily' && rankOf(x.cat) > rankOf(t.cat) && (j < 0 || rankOf(x.cat) > rankOf(active[j].cat))) j = q; });
        if (j < 0) { active = keep; return false; }
        active.splice(j, 1);
      }
      active.push(t); return true;
    }

    var stages = buildStages(c), reviewNo = 0;
    function nextReview() { var b = K.reviews[reviewNo % K.reviews.length], n = Math.floor(reviewNo++ / K.reviews.length), t = {}; for (var k in b) t[k] = b[k]; if (n) t.id += '_' + (n + 1); return t; }
    stages.forEach(function (st, si) {
      var prog = stages.length > 1 ? si / (stages.length - 1) : 1;
      var maxPhase = si === 0 ? 1 : c.days <= 45 ? 2 + Math.round(prog) : 1 + Math.ceil(prog * 3.4);
      var len = st.to - st.from + 1, long = len >= 21; st.isFinal = st.kind === 'last' || st.kind === 'day';
      /* 主役を決める：スコアの2乗に比例して順番が回ってくる（上位ほど多く登場） */
      var sumW = 0; focus.forEach(function (s) { var w = s.score * s.score * (pool[s.id].length ? 1 : .05); credit[s.id] += w; sumW += w; });
      var ord = focus.slice(); if (si > 0) ord.sort(function (x, y) { return credit[y.id] - credit[x.id] || rankOf(x.id) - rankOf(y.id); });
      var main = ord[0]; credit[main.id] -= sumW;
      var th = K.themes[main.id][Math.min(2, visits[main.id]++)];
      st.main = main.id; st.theme = th[0]; st.goal = th[1];
      var target = st.kind === 'day' ? 0 : st.isFinal && !long ? 1 : addN + (long ? 1 : 0);
      /* 長い計画では、行動を最後の月まで均等に配る */
      var remain = 0; focus.forEach(function (s) { remain += pool[s.id].length; });
      if (long && !st.isFinal) target = Math.min(target, Math.max(2, Math.ceil(1.4 * remain / (stages.length - si))));
      var once = 0, outs = 0, onceLeft = Math.max(1, Math.round(len / 7)) * Math.max(5, c.T * .5), fresh = [];
      function take(cat, onlyDaily) {
        var P = pool[cat];
        for (var j = 0; j < P.length; j++) {
          var t = P[j]; if (t.phase > maxPhase || (onlyDaily && t.kind !== 'daily')) continue;
          if (t.needs && Math.round(c.buy[t.needs] * 30.44) > st.to) continue;     /* まだ買っていない時期には出さない */
          if (st.isFinal && (t.kind === 'out' || (!long && t.phase > 2) || (t.cat === 'skin' && t.kind === 'daily'))) continue;   /* 直前に新しい肌ケアを始めない */
          if (t.kind === 'out') { if (outs >= 1 || c.days <= 3) continue; outs++; }
          else if (t.kind === 'once') { if (t.min > onceLeft || once >= (long ? 3 : 2)) continue; onceLeft -= t.min; once++; }
          else if (t.kind === 'weekly') { if (c.days <= 7 || t.min > c.T || active.filter(function (x) { return x.kind === 'weekly'; }).length >= (c.T <= 10 ? 2 : 4)) continue; active.push(t); }
          else if (!tryDaily(t)) continue;
          P.splice(j, 1); fresh.push(t); return true;
        }
        return false;
      }
      /* 買う・切るなどお金を使う行動は、予算が用意できる時期にそろえる */
      if (st.kind !== 'day') focus.forEach(function (s) {
        pool[s.id] = pool[s.id].filter(function (t) {
          if (t.kind !== 'out' || !t.needs) return true;
          var n = Math.round(c.buy[t.needs] * 30.44); if (n < st.from || n > st.to || outs >= (c.days <= 7 ? 1 : 2) || (st.kind === 'last' && !long)) return true;
          fresh.push(t); outs++; return false;
        });
      });
      var seq = [ord[0], ord[1], ord[0], ord[2], ord[3], ord[1], ord[4]].filter(Boolean), turn = 0;
      while (fresh.length < target && turn < 24) { take(seq[turn % seq.length].id); turn++; }
      /* 時間をしっかり使える人には、最初の時期から複数の領域の習慣を並行して入れる */
      if (c.T >= 30 && si <= 1 && !st.isFinal && a.q20 !== 'easy') for (var fi = 0; fi < ord.length && dayMin() < c.T * (si ? .5 : .3); fi++) take(ord[fi].id, true);
      /* 新しい行動を出し切ったら、見直しの行動を入れる */
      if (st.kind !== 'day' && c.days > 7) while (fresh.length < Math.min(2, target)) fresh.push(nextReview());
      if (st.isFinal) {
        var fin = K.tasks.filter(function (t) { return t.kind === 'final' && focus.some(function (s) { return s.id === t.cat; }) && eligible(t, c); }).sort(function (x, y) { return rankOf(x.cat) - rankOf(y.cat); });
        var onDay = ['ta_f1', 'lo_f1', 'po_f1', 'ha_f1'];
        if (st.kind === 'day') { fin = fin.filter(function (t) { return onDay.indexOf(t.id) >= 0; }); if (!fin.length) fin = K.tasks.filter(function (t) { return t.id === 'po_f1'; }); fin = fin.slice(0, 1); }
        else if (c.days <= 7) fin = fin.filter(function (t) { return t.id !== 'br_f1' && t.id !== 'po_f1' && t.id !== 'ta_f1'; });
        fresh = fresh.concat(fin.slice(0, Math.max(2, Math.min(4, focus.length))));
        st.theme = st.kind === 'day' ? 'いつもどおりで、当日を楽しむ' : '目標の日に向けた最終調整';
        st.goal = st.kind === 'day' ? '準備したことを信じて、楽しめた' : '当日の準備が前日の夜までに終わっている';
      } else if (si === 0 && c.days > 7) { st.theme = '現状の確認と準備'; st.goal = '7日間チャレンジを5日以上できた'; }
      st.items = fresh.map(function (t) { return pack(t, c); });
      st.keep = active.filter(function (t) { return fresh.indexOf(t) < 0; }).map(function (t) { return pack(t, c); });
      st.cats = []; [main.id].concat(fresh.map(function (t) { return t.cat; })).forEach(function (x) { if (st.cats.indexOf(x) < 0) st.cats.push(x); });
      st.dayMin = dayMin();
      st.buys = budget.buys.filter(function (b) { var n = Math.round(b.m * 30.44); return n >= st.from && n <= st.to; });
      st.yen = st.buys.reduce(function (n, b) { return n + b.yen; }, 0);
    });

    /* ---- 今日の3つ（合計が1日の時間を超えない） ---- */
    var used = {}, nowPool = K.tasks.filter(function (t) { return t.kind === 'now' && eligible(t, c); });
    function nextNow(cat, maxMin) { for (var j = 0; j < nowPool.length; j++) { var t = nowPool[j]; if (t.cat === cat && !used[t.id] && t.min <= maxMin) { used[t.id] = 1; return t; } } return null; }
    var today3 = [], left = c.T, cats = ranked.filter(function (s) { return !s.capped; }).map(function (s) { return s.id; });
    ['habit', 'clean', 'posture'].forEach(function (x) { if (cats.length < 3 && cats.indexOf(x) < 0) cats.push(x); });
    for (i = 0; i < cats.length && today3.length < 3; i++) { var x = nextNow(cats[i], Math.min(3, left - (2 - today3.length))); if (x) { today3.push(x); left -= x.min; } }

    for (i = 0; i < nowPool.length && today3.length < 3; i++) { var y = nowPool[i]; if (!used[y.id] && y.min <= left - (2 - today3.length) && ['habit', 'clean', 'posture'].indexOf(y.cat) >= 0) { used[y.id] = 1; today3.push(y); left -= y.min; } }

    /* ---- 7日間チャレンジ（1日目は「今日の3つ」） ---- */
    var chDays = Math.min(7, c.days), order = [0, 1, 0, 2, 1], top = cats.slice(0, 5);
    var ch = [{ day: 1, id: 'ch_1', kind: 'today3', title: '「今日の3つ」を終わらせる', how: '上の3つにチェックを入れたら、1日目は完了です。', min: c.T - left }];
    for (i = 2; i <= chDays; i++) {
      if (i === 7) { ch.push({ day: 7, id: 'ch_7', kind: 'review', title: '1週間をふり返り、来週も続ける1つを選ぶ', how: 'いちばんラクだったものを残す。しんどかったものは減らしてOK。', min: Math.min(5, c.T) }); break; }
      var pk = null; for (var z = 0; z < top.length && !pk; z++) pk = nextNow(top[(order[i - 2] + z) % top.length], c.T);
      ch.push(pk ? { day: i, id: pk.id, kind: 'task', cat: pk.cat, title: pk.title, how: pk.how, min: pk.min } : { day: i, id: 'ch_' + i, kind: 'rest', title: '今日の習慣を1つだけやる', how: '新しいことは足さない日。', min: 1 });
    }

    /* ---- TOP5カード ---- */
    var inRoad = {}; stages.forEach(function (s) { s.items.forEach(function (t) { if (t.kind !== 'final') (inRoad[t.cat] = inRoad[t.cat] || []).push(t); }); });
    var top5 = ranked.slice(0, 5).map(function (s, i) {
      var list = (inRoad[s.id] || []).slice(0, 3);
      if (list.length < 3) K.tasks.forEach(function (t) { if (list.length < 3 && t.cat === s.id && t.kind !== 'final' && t.kind !== 'out' && t.min <= Math.max(c.T, 5) && t.phase <= 2 && eligible(t, c) && !list.some(function (y) { return y.id === t.id; })) list.push(pack(t, c)); });
      var yen = budget.byCat.filter(function (b) { return b.id === s.id; })[0];
      var dm = list.filter(function (t) { return t.kind === 'daily'; }).reduce(function (n, t) { return n + t.min; }, 0) || 3;
      return { rank: i + 1, id: s.id, label: s.label, score: s.score, reason: reason(s, c), list: list, yen: yen ? yen.yen : 0, min: Math.min(c.T, dm), inPlan: focus.some(function (f) { return f.id === s.id; }), part: s.part };
    });

    return { a: a, start: start, target: a.target, days: c.days, period: periodBand(c.days), yen: c.yen, T: c.T, F: c.F, minor: c.minor, derm: c.derm, inflamed: c.inflamed, dermNow: a.sk5 === 'now', lowConf: a.q3 != null && a.q3 <= 2,
      ranked: ranked, top5: top5, focus: focus.map(function (s) { return s.id; }), budget: budget, stages: stages, today3: today3.map(function (t) { return pack(t, c); }), challenge: ch,
      free: K.tasks.filter(function (t) { return top.indexOf(t.cat) >= 0 && (t.kind === 'daily' || t.kind === 'once') && !t.needs && t.phase === 1 && t.min <= Math.max(c.T, 5) && eligible(t, c); })
        .sort(function (x, y) { return rankOf(x.cat) - rankOf(y.cat); }).slice(0, 6).map(function (t) { return t.title; }) };
  }

  g.ENGINE = { today: today, addDays: addDays, addMonths: addMonths, diff: diff, valid: valid, eventDate: eventDate, eventChoices: eventChoices, clampTarget: clampTarget, periodBand: periodBand, MAX_DAYS: MAX_DAYS,
    pages: pages, optionsOf: optionsOf, normalize: normalize, answered: answered, label: label, plan: plan, Q: QMAP, yenOf: yenOf, minOf: minOf, topConcern: topConcern, WEIGHTS: W };
  if (typeof module !== 'undefined') module.exports = g.ENGINE;
})(typeof window !== 'undefined' ? window : globalThis);
