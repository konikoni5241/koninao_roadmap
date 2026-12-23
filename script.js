/* =========================================================
   script.js ― 画面の表示と操作
   ========================================================= */
(function () {
  'use strict';
  var CFG = window.APP_CONFIG, D = window.APP_DATA, E = window.ENGINE, S = window.SYNC;
  var KEY = 'akanuke-roadmap-v1', VER = 1;
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function yen(n) { return Number(n).toLocaleString('ja-JP') + '円'; }
  function md(s) { var p = s.split('-'); return +p[1] + '/' + +p[2]; }
  function ymd(s) { var p = s.split('-'); return p[0] + '年' + +p[1] + '月' + +p[2] + '日'; }
  var CAT = {}; D.CATEGORIES.forEach(function (c) { CAT[c.id] = c.label; });

  /* ==================== 保存（この端末の中だけ） ==================== */
  var st = load(), storageOk = true;
  function blank() { return { v: VER, draft: null, res: null, attempt: 0 }; }
  function load() { try { var x = JSON.parse(localStorage.getItem(KEY)); if (x && x.v === VER) return x; } catch (e) { } return blank(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { storageOk = false; } }

  /* ==================== 画面の切り替え ==================== */
  function show(id) {
    $$('.scr').forEach(function (x) { x.hidden = x.id !== id; });
    $('#tab').hidden = id !== 'scr-res'; document.body.classList.toggle('has-tab', id === 'scr-res');
    window.scrollTo(0, 0);
  }
  var tt; function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 3200); }
  function applyChar(r) { if (CFG.showCharacter === false) $$('[data-char]', r).forEach(function (x) { x.remove(); }); }

  /* ==================== トップ ==================== */
  function renderTop() {
    var t = E.today();
    $('#top-by').textContent = CFG.instagramName || '';
    var ev = [['valentine', 'バレンタイン'], ['newterm', '新学期'], ['summer', '夏休み'], ['xmas', 'クリスマス']].map(function (x) { var d = E.eventDate(x[0], t); return { n: x[1], d: d, days: E.diff(t, d) }; }).sort(function (a, b) { return a.days - b.days; });
    $('#top-events').innerHTML = ev.map(function (x) { return '<li><span class="count__n">' + x.n + '<small>' + md(x.d) + '</small></span><span class="count__d"><b>' + x.days + '</b>日</span><i style="--w:' + Math.max(2, x.days / 366 * 100).toFixed(1) + '%"></i></li>'; }).join('');
    var h = '';
    if (st.res) h += '<button type="button" class="btn" data-go="open">自分のロードマップを開く</button><button type="button" class="btn btn--sub" data-go="start">もう一度診断する</button>';
    else if (st.draft && Object.keys(st.draft.a).length) h += '<button type="button" class="btn" data-go="resume">続きから答える</button><button type="button" class="btn btn--sub" data-go="start">最初から始める</button>';
    else h += '<button type="button" class="btn" data-go="start">無料でロードマップを作る</button>';
    $('#top-cta').innerHTML = h;
    $('#top-notice').innerHTML = noticeHtml();
    show('scr-top');
  }
  function noticeHtml() {
    if (!S.enabled()) return '回答と結果は、この端末のブラウザの中だけに保存します。';
    if (S.isOff()) return '回答データを送らない設定になっています。診断はそのまま使えます。';
    return '回答内容は、個人を特定しない形で集計・分析し、コンテンツやサービスの改善に活用します。診断が完了すると、選んだ回答と結果が1件の記録として保存されます。名前や連絡先は聞きません。<a href="./privacy.html">くわしい内容・送らない設定</a>';
  }
  $('#top-cta').addEventListener('click', function (e) {
    var b = e.target.closest('[data-go]'); if (!b) return; var g = b.dataset.go;
    if (g === 'open') return openResult();
    if (g === 'start') st.draft = { a: {}, i: 0, t: Date.now() };
    save(); startQuiz();
  });

  /* ==================== 質問 ==================== */
  /* 質問の区切りごとに出す、キャラクターのひとこと（data.js の STEPS と同じ順） */
  var COACH = ['まずはゴールの日から決めよか。', '次は自分のこと、教えてな。', 'どんな自分になりたい？', '気になるとこ、正直でええで。', 'いつも通りで答えてな。', '無理のない範囲でええからな。', 'ラスト、会話と恋愛のことや。'];
  var a, idx, dir = 1;
  function startQuiz() { a = st.draft.a; if (a.target && E.diff(E.today(), a.target) < 1) { delete a.ev; delete a.target; st.draft.i = 0; } idx = Math.min(st.draft.i || 0, E.pages(a).length - 1); history.pushState({ q: idx }, ''); renderQ(); }
  function saveDraft() { st.draft.a = a; st.draft.i = idx; save(); }
  function renderQ() {
    var ps = E.pages(a), p = ps[idx]; saveDraft();
    $('#q-step').textContent = D.STEPS[p.step];
    /* 追加質問でページ数が変わるので、残りは「約」で表示 */
    var left = ps.length - idx; $('#q-left').textContent = left > 1 ? 'あと約' + left + '問' : 'ラスト1問';
    var pct = Math.round(idx / ps.length * 100); $('#q-bar i').style.width = Math.max(3, pct) + '%'; $('#q-bar').setAttribute('aria-valuenow', pct);
    var multi = p.qs.length > 1, h = '';
    if (CFG.showCharacter !== false && (idx === 0 || ps[idx - 1].step !== p.step)) h += '<div class="say"><img src="./char-face.webp" width="294" height="320" alt=""><p>' + COACH[p.step] + '</p></div>';
    if (idx === 0) h += '<p class="note note--top">' + noticeHtml() + '</p>';
    if (multi) h += '<h2 tabindex="-1">' + esc(p.title) + '</h2>' + (p.sub ? '<p class="qb__sub">' + esc(p.sub) + '</p>' : '');
    p.qs.forEach(function (id) { h += qHtml(E.Q[id], multi, p.sub); });
    var b = $('#q-body'); b.innerHTML = h; b.classList.remove('in-f', 'in-b'); void b.offsetWidth; b.classList.add(dir > 0 ? 'in-f' : 'in-b');
    show('scr-quiz'); updateFoot(); var hd = $('h2', b); if (hd) hd.focus({ preventScroll: true });
  }
  function qHtml(q, sub, subText) {
    var h = '<fieldset class="q' + (sub ? ' q--sub' : '') + '" data-q="' + q.id + '"><legend>' + (sub ? '' : '<h2 tabindex="-1">') + esc(q.text) + (sub ? '' : '</h2>') + '</legend>';
    if (!sub && subText) h += '<p class="qb__sub">' + esc(subText) + '</p>';
    var v = a[q.id];
    if (q.type === 'scale') {
      h += '<div class="scale">'; for (var i = 0; i <= 10; i++) h += '<label><input type="radio" name="' + q.id + '" value="' + i + '"' + (v === i ? ' checked' : '') + '><span>' + i + '</span></label>';
      return h + '</div><p class="scale__cap"><span>0：' + esc(q.lo) + '</span><span>10：' + esc(q.hi) + '</span></p></fieldset>';
    }
    var t = E.today(), type = q.type === 'multi' ? 'checkbox' : 'radio';
    h += '<div class="opts' + (sub ? ' opts--chip' : '') + '">';
    E.optionsOf(a, q).forEach(function (o) {
      var on = Array.isArray(v) ? v.indexOf(o.id) >= 0 : v === o.id, side = '';
      if (q.id === 'ev' && o.id !== 'custom') { var d = E.eventDate(o.id, t); side = '<em>' + md(d) + '　あと' + E.diff(t, d) + '日</em>'; }
      h += '<label class="opt"><input type="' + type + '" name="' + q.id + '" value="' + o.id + '"' + (on ? ' checked' : '') + '><span>' + esc(o.label) + side + '</span></label>';
    });
    h += '</div>';
    if (q.id === 'ev') h += '<div id="ev-x">' + evExtra() + '</div>';
    if (q.id === 'q14') h += '<div id="yen-x">' + yenExtra() + '</div>';
    return h + '</fieldset>';
  }
  /* 目標日の確認・変更 */
  function evExtra() {
    if (!a.ev) return ''; var t = E.today(), ch = E.eventChoices(a.ev, t), h = '<div class="aim">';
    if (ch.length > 1) h += '<p class="aim__q">もうすぐですね。どちらを目標にしますか？</p><div class="opts opts--chip">' + ch.map(function (d, i) { return '<label class="opt"><input type="radio" name="evpick" value="' + d + '"' + (a.target === d ? ' checked' : '') + '><span>' + (i ? '次の回' : '今回') + '（' + d.slice(0, 4) + '年' + md(d) + '・あと' + E.diff(t, d) + '日）</span></label>'; }).join('') + '</div>';
    if (a.ev === 'custom' || a.ev === 'newterm' || a.ev === 'summer') h += '<label class="aim__date">' + (a.ev === 'custom' ? '目標の日' : '学校や地域に合わせて日付を変えられます') + '<input type="date" id="ev-date" min="' + E.addDays(t, 1) + '" max="' + E.addDays(t, E.MAX_DAYS) + '" value="' + esc(a.target || '') + '"></label>';
    if (a.target) h += '<p class="aim__n">目標まであと<b>' + E.diff(t, a.target) + '</b>日</p><p class="aim__d">' + ymd(a.target) + '</p>';
    return h + '</div>';
  }
  function yenExtra() {
    if (a.q14 !== 'free') { var o = E.Q.q14.options.filter(function (x) { return x.id === a.q14; })[0]; return o && o.yen ? '<p class="qb__sub">計画では月' + yen(o.yen) + 'として計算します。金額はあとから変えられます。</p>' : ''; }
    return '<label class="aim__date">月に使える金額（円）<input type="number" inputmode="numeric" id="yen-in" min="0" max="300000" step="100" placeholder="例：2500" value="' + (typeof a.yen === 'number' ? a.yen : '') + '"></label>';
  }
  function needsNext(p) { var q = E.Q[p.qs[0]]; return p.qs.length > 1 || q.type !== 'single'; }
  function pageDone(p) { return p.qs.every(function (id) { return E.answered(a, id); }); }
  function updateFoot() { var ps = E.pages(a), p = ps[idx], done = pageDone(p); $('#q-foot').hidden = !(needsNext(p) || done); $('#q-next').disabled = !done; $('#q-next').textContent = idx === ps.length - 1 ? 'ロードマップを作る' : '次へ'; }

  /* 回答欄の入力（質問画面と、結果画面の変更ダイアログで共用） */
  function handleInput(e, root, after) {
    var n = e.target, t = E.today();
    if (n.id === 'ev-date') { if (E.valid(n.value)) { a.target = E.clampTarget(n.value, t); if (a.target !== n.value) toast('目標日は明日から2年以内で選べます'); $('#ev-x', root).innerHTML = evExtra(); } else delete a.target; return after(false); }
    if (n.id === 'yen-in') { var y = n.value === '' ? NaN : Number(n.value); if (y >= 0) a.yen = Math.min(300000, Math.round(y)); else delete a.yen; return after(false); }
    if (n.name === 'evpick') { a.target = n.value; $('#ev-x', root).innerHTML = evExtra(); return after(false); }
    var f = n.closest('[data-q]'); if (!f || !n.name) return; var q = E.Q[f.dataset.q];
    if (q.type === 'multi') {
      var only = q.options.filter(function (o) { return o.only; }).map(function (o) { return o.id; });
      if (n.checked && only.length) $$('input', f).forEach(function (x) { if (x !== n && (only.indexOf(n.value) >= 0 || only.indexOf(x.value) >= 0)) x.checked = false; });
      a[q.id] = $$('input:checked', f).map(function (x) { return x.value; });
    } else a[q.id] = q.type === 'scale' ? +n.value : n.value;
    if (q.id === 'ev') { var ch = E.eventChoices(a.ev, t); if (ch.length === 1) a.target = ch[0]; else delete a.target; $('#ev-x', root).innerHTML = evExtra(); $('#ev-x', root).scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    if (q.id === 'q14') { $('#yen-x', root).innerHTML = yenExtra(); if (a.q14 === 'free') { var yi = $('#yen-in', root); if (yi) yi.focus(); } }
    after(q.type === 'single');
  }
  var adv;
  $('#q-body').addEventListener('change', function (e) {
    handleInput(e, $('#q-body'), function (auto) {
      saveDraft(); updateFoot(); clearTimeout(adv);
      var p = E.pages(a)[idx]; if (auto && p.qs.length === 1 && tapped) adv = setTimeout(next, 260);
    });
  });
  $('#q-body').addEventListener('input', function (e) { if (e.target.id === 'yen-in') handleInput(e, $('#q-body'), function () { saveDraft(); updateFoot(); }); });
  /* キーボードの矢印で選んでいる途中に勝手に進まないよう、タップ・クリックのときだけ自動で進む */
  var tapped = false; document.addEventListener('pointerdown', function () { tapped = true; }, true); document.addEventListener('keydown', function () { tapped = false; }, true);
  $('#q-next').addEventListener('click', next);
  $('#q-back').addEventListener('click', function () { history.back(); });
  function next() {
    clearTimeout(adv); var ps = E.pages(a); if (!pageDone(ps[idx])) return;
    if (idx >= ps.length - 1) return finish();
    idx++; dir = 1; history.pushState({ q: idx }, ''); renderQ();
  }
  window.addEventListener('popstate', function () {
    if ($('#dlg').open) $('#dlg').close();
    if ($('#scr-quiz').hidden) { if (st.res && !$('#scr-res').hidden) { renderTop(); } return; }
    clearTimeout(adv); if (idx > 0) { idx--; dir = -1; renderQ(); } else renderTop();
  });

  /* ==================== 診断完了 ==================== */
  function finish() {
    var t = E.today(); a = E.normalize(a); if (E.diff(t, a.target) < 1) { toast('目標日を過ぎました。もう一度選んでください'); idx = 0; delete a.target; delete a.ev; return renderQ(); }
    var p = E.plan(a, t), id = S.newId(); st.attempt = (st.attempt || 0) + 1;
    var sec = Math.round((Date.now() - (st.draft.t || Date.now())) / 1000);
    st.res = { id: id, a: a, first: t, start: t, done: {}, daily: {}, sent: false }; st.draft = null; save();
    /* 結果の表示を先に。送信の成功・失敗は表示に影響しない */
    $('#calc-n').innerHTML = '<b>' + p.days + '</b>日'; show('scr-calc');
    setTimeout(function () { openResult(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 1100);
    try { if (S.submit(payload(id, p, sec))) { st.res.sent = true; save(); } } catch (e) { /* 統計の失敗で診断を止めない */ }
  }
  function payload(id, p, sec) {
    var ans = {}; D.QUESTIONS.forEach(function (q) { if (p.a[q.id] !== undefined) ans[q.id] = p.a[q.id]; });
    var score = {}; p.ranked.forEach(function (r) { score[r.id] = r.score; });
    return { v: 1, action: 'submit', id: id, attempt: st.attempt > 1 ? 2 : 1, lv: D.LOGIC_VERSION, qv: D.QUESTION_VERSION, sec: Math.min(sec, 86400), target: p.target, yen: p.yen, a: ans,
      r: { rank: p.top5.map(function (x) { return x.id; }), score: score, focus: p.focus, stages: p.stages.length } };
  }

  /* ==================== 結果 ==================== */
  var P;
  function evName(x) { var o = E.label('ev', x.ev); return x.ev === 'custom' ? '目標の日' : /後$/.test(o) ? o + 'の目標日' : o; }
  function openResult() { history.pushState({ r: 1 }, ''); renderRes(); show('scr-res'); }
  function dayIndex() { return E.diff(st.res.start, E.today()); }
  function stageNow() { var d = Math.max(0, dayIndex()); return P.stages.filter(function (s) { return d >= s.from && d <= s.to; })[0] || P.stages[P.stages.length - 1]; }
  function allChecks() {
    var ids = {}; P.today3.forEach(function (t) { ids[t.id] = 1; }); P.challenge.forEach(function (c) { if (c.kind !== 'today3') ids[c.id] = 1; });
    P.stages.forEach(function (s) { s.items.forEach(function (t) { ids[t.id] = 1; }); }); return Object.keys(ids);
  }
  function rate() { var l = allChecks(), n = l.filter(function (i) { return st.res.done[i]; }).length; return { n: n, all: l.length, pct: l.length ? Math.round(n / l.length * 100) : 0 }; }
  function chk(id, t, x) {
    x = x || {}; var key = x.daily ? 'd' : 'o', on = x.daily ? (st.res.daily[E.today()] || []).indexOf(id) >= 0 : !!st.res.done[id];
    return '<li class="task"><label><input type="checkbox" data-' + key + '="' + esc(id) + '"' + (on ? ' checked' : '') + '><span class="task__b"><b>' + esc(t.title) + '</b><small>' + esc(t.how) + '</small><i>' + (x.pre ? esc(x.pre) + '・' : '') + (t.kind === 'out' ? '時間は別枠' : '約' + t.min + '分') + (x.freq ? '・' + esc(t.freq) : '') + '</i></span></label></li>';
  }

  function renderRes() {
    var R = st.res, t = E.today(), y = window.scrollY; P = E.plan(R.a, R.start);
    var left = E.diff(t, P.target), h = '';
    /* --- 頭 --- */
    h += '<header class="rh"><div class="rh__in"><p class="rh__t">あなたの垢抜けロードマップが完成！</p>';
    if (left >= 1) h += '<p class="rh__ev">' + esc(evName(P.a)) + 'まで残り</p><p class="rh__n"><b>' + left + '</b>日</p>';
    else if (left === 0) h += '<p class="rh__ev">' + esc(evName(P.a)) + '</p><p class="rh__n rh__n--s"><b>今日が当日</b></p>';
    else h += '<p class="rh__ev">' + md(P.target) + 'の目標日を過ぎました</p><p class="rh__n rh__n--s"><b>おつかれさま</b></p><button type="button" class="btn btn--w" data-ed="ev">次の目標日を決める</button>';
    var span = Math.max(1, E.diff(R.first, P.target)), pos = Math.max(0, Math.min(100, E.diff(R.first, t) / span * 100));
    h += '<div class="ruler" aria-hidden="true"><i style="width:' + pos + '%"></i><span>' + md(R.first) + '</span><span>' + md(P.target) + '</span></div>';
    h += '<p class="rh__lead">あなたが最初に変えるべきことは、この3つ。</p><ol class="rh__top">' + P.top5.slice(0, 3).map(function (x) { return '<li>' + esc(x.label) + '</li>'; }).join('') + '</ol>';
    h += '<div class="say say--d" data-char><img src="./char-face.webp" width="294" height="320" alt=""><p>' + line() + '</p></div></div></header><div class="wrap">';

    /* --- 安全のための案内 --- */
    if (P.derm) h += '<div class="care"><b>肌について先に知っておいてほしいこと</b><p>' + (P.inflamed ? '痛み・腫れ・膿があるニキビは、' : '長く続いているニキビは、') + 'セルフケアだけで何とかしようとせず、皮膚科で相談するのがおすすめです。' + (P.minor ? '保護者の人に「皮膚科に行きたい」と伝えてみてください。' : '') + 'この計画は診察の代わりにはなりません。</p></div>';
    else if (P.dermNow) h += '<div class="care"><b>皮膚科に通っている人へ</b><p>スキンケアは、医師の指示を優先してください。新しく何かを足すときも、先に相談すると安心です。</p></div>';
    if (P.lowConf) h += '<div class="care"><b>点数が低くても、大丈夫です</b><p>自信は今の状態を表しただけのものです。気持ちのしんどさが続くときは、家族・先生・友だちなど話しやすい人や、学校や地域の相談窓口を頼ってください。</p></div>';

    /* --- 今日 --- */
    h += '<section id="s-today"><div id="today-box">' + todayHtml() + '</div></section>';

    /* --- 条件の変更 --- */
    h += '<section class="cond" aria-label="計画の条件"><dl><div><dt>月の予算</dt><dd>' + yen(P.yen) + '</dd></div><div><dt>1日の時間</dt><dd>' + esc(E.label('q15', P.a.q15)) + '</dd></div><div><dt>目標日</dt><dd>' + P.target.slice(0, 4) + '/' + md(P.target) + '</dd></div></dl>'
      + '<div class="cond__b"><button type="button" data-ed="q14">予算を変更する</button><button type="button" data-ed="q15">1日に使える時間を変更する</button><button type="button" data-ed="ev">目標日を変更する</button></div></section>';

    /* --- TOP5 --- */
    h += '<section id="s-top5"><h2 class="h-sec">改善優先順位 TOP5</h2><p class="sec-sub">優先度は、あなたの計画で取り組む順番を決めるための指標です。外見の点数ではありません。</p>';
    P.top5.forEach(function (x) {
      h += '<article class="pr' + (x.rank === 1 ? ' pr--1' : '') + '"><header><span class="pr__r">' + x.rank + '</span><h3>' + esc(x.label) + '</h3><p class="pr__s"><b>' + x.score + '</b>/100</p></header><i class="pr__bar"><i style="width:' + x.score + '%"></i></i>'
        + '<h4>優先すべき理由</h4><p>' + esc(x.reason) + '</p><h4>実践内容</h4><ul>' + x.list.map(function (t) { return '<li>' + esc(t.title) + '</li>'; }).join('') + '</ul>'
        + '<dl class="pr__c"><div><dt>必要な予算</dt><dd>' + (x.yen ? '目標日まで約' + yen(x.yen) : '0円') + '</dd></div><div><dt>必要な時間</dt><dd>1日約' + x.min + '分</dd></div></dl>'
        + (x.inPlan ? '' : '<p class="pr__later">今の時間と予算では、上位の項目が安定してから始めます。</p>')
        + '<details><summary>スコアの内訳</summary>' + partHtml(x.part) + '</details></article>';
    });
    h += '<details class="more"><summary>10領域すべてのスコア</summary><ul class="bars">' + P.ranked.map(function (x) { return '<li><span>' + esc(x.label) + '</span><i><i style="width:' + x.score + '%"></i></i><b>' + x.score + '</b></li>'; }).join('') + '</ul></details></section>';

    /* --- ロードマップ --- */
    var now = stageNow();
    h += '<section id="s-road"><h2 class="h-sec">目標日までのロードマップ</h2><p class="sec-sub">' + (P.focus.length) + 'つの領域にしぼって、新しい行動を少しずつ足していきます。</p><ol class="road">';
    P.stages.forEach(function (s) {
      var isNow = s === now && left >= 0, past = !isNow && s.end < t;
      h += '<li class="' + (isNow ? 'is-now' : past ? 'is-past' : '') + '"><details' + (isNow || (s.kind === 'first') ? ' open' : '') + '><summary><span class="road__w">' + esc(s.label) + '<small>' + md(s.start) + (s.start === s.end ? '' : '〜' + md(s.end)) + '</small></span><span class="road__t">' + esc(s.theme) + (isNow ? '<em>今ここ</em>' : '') + '</span></summary><div class="road__in">'
        + '<p class="tags">' + s.cats.map(function (c) { return '<span>' + esc(CAT[c]) + '</span>'; }).join('') + '</p>'
        + '<h4>この期間に始めること</h4><ul class="tasks">' + s.items.map(function (x) { return chk(x.id, x, { freq: 1 }); }).join('') + '</ul>'
        + (s.keep.length ? '<h4>続けること</h4><ul class="keep">' + s.keep.map(function (x) { return '<li>' + esc(x.title) + '<small>' + x.freq + '・' + x.min + '分</small></li>'; }).join('') + '</ul>' : '')
        + (s.buys.length ? '<h4>この期間に使うお金（目安）</h4><ul class="keep">' + s.buys.map(function (b) { return '<li>' + esc(b.name) + (b.again ? '（買い足し・次回）' : '') + '<small>約' + yen(b.yen) + '</small></li>'; }).join('') + '</ul>' : '')
        + '<p class="road__g"><b>できたかの目安</b>' + esc(s.goal) + '</p>' + (s.dayMin ? '<p class="road__m">習慣の合計：1日約' + s.dayMin + '分</p>' : '') + '</div></details></li>';
    });
    h += '</ol></section>';

    /* --- 予算 --- */
    var B = P.budget, max = Math.max(1, B.total);
    h += '<section id="s-money"><h2 class="h-sec">予算シミュレーション</h2><dl class="mon"><div><dt>月間予算</dt><dd>' + yen(B.monthly) + '</dd></div><div><dt>目標日までに使える合計</dt><dd>' + yen(B.total) + '<small>' + B.months + 'ヶ月分</small></dd></div><div><dt>計画で使う合計（推定）</dt><dd>' + (B.spend ? '約' : '') + yen(B.spend) + '</dd></div></dl>';
    if (B.byCat.length) {
      h += '<h3>推奨する配分</h3><ul class="alloc">' + B.byCat.map(function (x) { return '<li><span>' + esc(x.label) + '</span><i><i style="width:' + (x.yen / max * 100).toFixed(1) + '%"></i></i><b>約' + yen(x.yen) + '</b></li>'; }).join('') + '<li class="is-rest"><span>残しておくお金</span><i><i style="width:' + (B.rest / max * 100).toFixed(1) + '%"></i></i><b>' + yen(B.rest) + '</b></li></ul>';
      h += '<h3>優先的にお金を使う項目</h3><ol class="buy">' + B.buys.filter(function (b) { return !b.again; }).slice(0, 6).map(function (b) { return '<li><b>' + esc(b.name) + '</b><span>約' + yen(b.yen) + '</span><small>' + (b.m === 0 ? '最初の月' : (b.m + 1) + 'ヶ月目') + '。' + esc(b.need) + '</small></li>'; }).join('') + '</ol>';
      if (B.rest > 0) h += '<p class="sec-sub">予算を使い切る必要はありません。残りは予備や貯金に回してOKです。</p>';
    } else h += '<p class="plain">' + (B.monthly ? '今の優先順位と予算では、買い足しなしで進められます。' : 'この計画は、お金を使わずに進められる行動だけで作っています。') + '</p>';
    h += '<h3>無料でできる行動</h3><ul class="dots">' + P.free.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><p class="note">金額はすべて、店や時期で変わる推定の目安です。特定の商品の価格ではありません。家にあるもの・家庭で出してもらっているものは、買わなくて大丈夫です。</p></section>';

    /* --- 保存・Instagram --- */
    h += '<section id="s-save"><h2 class="h-sec">保存して、何度も見返す</h2><p class="sec-sub">同じ端末・同じブラウザなら、サイトを閉じても続きから開けます。</p><div class="acts"><button type="button" class="btn" data-act="img">結果を画像で保存する</button><button type="button" class="btn btn--sub" data-act="print">印刷・PDFで保存する</button></div>';
    var rel = Object.keys(CFG.relatedSites || {}).filter(function (k) { return CFG.relatedSites[k].url && P.top5.some(function (x) { return x.id === k; }); });
    if (rel.length) h += '<h3>もっとくわしく調べる</h3><ul class="links">' + rel.map(function (k) { return '<li><a href="' + esc(CFG.relatedSites[k].url) + '">' + esc(CFG.relatedSites[k].title) + '</a></li>'; }).join('') + '</ul>';
    if (CFG.instagramUrl) h += '<div class="ig"><div data-char><img src="./char.webp" width="581" height="760" alt="垢抜け関西人のキャラクター"></div><div><p>' + esc(P.top5[0].label) + 'のコツは、Instagramで発信中。</p><a class="btn btn--w" href="' + esc(CFG.instagramUrl) + '" target="_blank" rel="noopener noreferrer">' + 'Instagramを見る</a></div></div>';
    h += '<div class="acts acts--s"><button type="button" data-act="again">もう一度診断する</button><button type="button" data-act="reset">この端末のデータを初期化する</button></div>';
    if (R.sent) h += '<p class="note">診断ID：<code>' + esc(R.id) + '</code><br>送信した回答の削除は<a href="./privacy.html#delete">プライバシー案内</a>からできます。</p>';
    h += '<p class="note">この結果は行動計画の提案です。医学的な診断ではありません。体や肌に合わないと感じたら中止してください。相手がいる行動では、相手の気持ちと都合を最優先に。</p></section><p class="fine">結果や効果を保証するものではありません</p></div>';
    var el = $('#scr-res'); el.innerHTML = h; applyChar(el); updateRate(); window.scrollTo(0, y);
  }
  function line() {
    var x = P.top5[0].id, m = { skin: '肌はあせらんでええ。やさしく、毎日や。', hair: 'まずは髪や。写真3枚、今すぐ保存しよ。', brow: '眉は剃りすぎ注意やで。はみ出しだけや。', clean: '清潔感は才能ちゃう。確認する回数や。', fashion: '服は買う前に、まず並べてみよか。', body: '1日5分でええ。休む日も作戦のうちや。', posture: '背すじ伸ばすんは、今この瞬間からできるで。', talk: 'うまい話より、まずあいさつ1回や。', love: '進むんは1段ずつ。相手の気持ちが先やで。', habit: '続けられた日を数えよ。休んだ日はノーカンや。' }[x];
    return P.days <= 7 ? '時間ないから、できることだけやろ。' : m;
  }
  function partHtml(p) {
    var W = E.WEIGHTS, n = { need: '現在の改善必要度', worry: '悩みの強さ', ideal: '理想との関連', period: '期間との相性', budget: '予算でできる度合い', time: '時間との相性', ease: '始めやすさ' };
    return '<ul class="bars bars--s">' + Object.keys(W).map(function (k) { return '<li><span>' + n[k] + '</span><i><i style="width:' + Math.round(p[k] * 100) + '%"></i></i><b>' + Math.round(p[k] * W[k]) + '<small>/' + W[k] + '</small></b></li>'; }).join('') + '</ul>';
  }

  /* --- 今日のタスク --- */
  function todayHtml() {
    var d = dayIndex(), R = st.res, t = E.today(), left = E.diff(t, P.target), h = '';
    h += '<div class="rate"><p>達成率 <b id="rate-n"></b></p><i><i id="rate-b"></i></i><small id="rate-s"></small></div>';
    if (left < 0) h += '<h2 class="h-sec">ここまでの記録</h2><p class="plain">続けた日は' + Object.keys(R.daily).length + '日。残したい習慣は、そのまま続けて大丈夫です。</p>';
    else if (d <= 0) h += '<h2 class="h-sec">今日から始める3つの行動</h2><p class="sec-sub">合計で約' + P.today3.reduce(function (n, x) { return n + x.min; }, 0) + '分。今すぐできて、お金はかかりません。</p><ul class="tasks tasks--big">' + P.today3.map(function (x) { return chk(x.id, x, { pre: CAT[x.cat] }); }).join('') + '</ul>';
    else {
      var s = stageNow(), list = s.items.concat(s.keep), daily = list.filter(function (x) { return x.kind === 'daily'; });
      var week = []; for (var i = 1; i < 7; i++) week = week.concat(R.daily[E.addDays(t, -i)] || []);
      var weekly = list.filter(function (x) { return x.kind === 'weekly' && week.indexOf(x.id) < 0; }).slice(0, 1);
      var once = s.items.filter(function (x) { return x.kind !== 'daily' && x.kind !== 'weekly' && !(R.done[x.id] && R.done[x.id] !== t); }).slice(0, 1);
      var ch = P.challenge.filter(function (c) { return c.day === d + 1 && c.kind !== 'today3'; });
      h += '<h2 class="h-sec">今日のタスク</h2><p class="sec-sub">' + esc(s.label) + '：' + esc(s.theme) + '</p><ul class="tasks tasks--big">'
        + ch.map(function (c) { return chk(c.id, c, { pre: '7日間チャレンジ DAY' + c.day }); }).join('') + daily.map(function (x) { return chk(x.id, x, { daily: 1, freq: 1 }); }).join('') + weekly.map(function (x) { return chk(x.id, x, { daily: 1, freq: 1 }); }).join('') + once.map(function (x) { return chk(x.id, x, { pre: 'この期間に1回' }); }).join('') + '</ul>'
        + '<p class="sec-sub">全部できない日は、1つだけでOK。これまでに記録した日は<span id="day-n">' + Object.keys(R.daily).length + '</span>日です。</p>';
    }
    if (left >= 0 && d < 7) {
      h += '<h3 class="ch-h">最初の' + P.challenge.length + '日間チャレンジ</h3><ol class="ch">' + P.challenge.map(function (c) {
        var on = c.kind === 'today3' ? P.today3.every(function (x) { return R.done[x.id]; }) : !!R.done[c.id];
        return '<li class="' + (c.day === d + 1 ? 'is-now' : '') + '"><label><span class="ch__d">DAY' + c.day + '<small>' + md(E.addDays(R.start, c.day - 1)) + '</small></span><span class="ch__b"><b>' + esc(c.title) + '</b><small>' + esc(c.how) + '（約' + c.min + '分）</small></span><input type="checkbox" ' + (c.kind === 'today3' ? 'data-t3 disabled' : 'data-o="' + esc(c.id) + '"') + (on ? ' checked' : '') + ' aria-label="DAY' + c.day + ' 完了"></label></li>';
      }).join('') + '</ol>';
    }
    return h;
  }
  function updateRate() { var r = rate(); if (!$('#rate-n')) return; $('#rate-n').textContent = r.pct + '%'; $('#rate-b').style.width = r.pct + '%'; $('#rate-s').textContent = '計画の行動 ' + r.n + ' / ' + r.all + ' 完了'; }

  $('#scr-res').addEventListener('change', function (e) {
    var n = e.target, R = st.res, t = E.today(), id;
    if ((id = n.dataset.o)) {
      if (n.checked) { R.done[id] = t; } else delete R.done[id];
      $$('[data-o="' + id + '"]').forEach(function (x) { x.checked = n.checked; });
      var t3 = $('[data-t3]'); if (t3) t3.checked = P.today3.every(function (x) { return R.done[x.id]; });
    } else if ((id = n.dataset.d)) {
      var l = R.daily[t] || []; l = l.filter(function (x) { return x !== id; }); if (n.checked) { l.push(id); if (!R.done[id]) { R.done[id] = t; $$('[data-o="' + id + '"]').forEach(function (x) { x.checked = true; }); } }
      if (l.length) R.daily[t] = l; else delete R.daily[t];
    } else return;
    save(); updateRate(); if ($('#day-n')) $('#day-n').textContent = Object.keys(R.daily).length; if (!storageOk) toast('このブラウザでは進み具合を保存できません');
    else if (n.checked && P.today3.some(function (x) { return x.id === id; }) && P.today3.every(function (x) { return R.done[x.id]; })) toast('今日の3つ、完了。ええスタートやん！');
  });
  $('#scr-res').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ed],[data-act]'); if (!b) return;
    if (b.dataset.ed) return edit(b.dataset.ed);
    var act = b.dataset.act;
    if (act === 'print') { $$('details', $('#scr-res')).forEach(function (d) { d.open = true; }); window.print(); }
    if (act === 'img') saveImage();
    if (act === 'again') { st.draft = { a: {}, i: 0, t: Date.now() }; save(); startQuiz(); }
    if (act === 'reset') confirmBox('この端末のデータを初期化しますか？', '診断結果・チェックした記録・途中の回答が消えます。元には戻せません。', '初期化する', function () { st = blank(); try { localStorage.removeItem(KEY); } catch (x) { } renderTop(); toast('初期化しました'); });
  });

  /* ==================== ダイアログ ==================== */
  var dlg = $('#dlg'), dlgOk = null;
  function openDlg(h, ok) { dlg.innerHTML = '<form method="dialog"><div class="dlg__b">' + h + '</div></form>'; dlgOk = ok; dlg.showModal(); }
  dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target.closest('[data-x]')) { e.preventDefault(); dlg.close(); } else if (e.target.closest('[data-ok]')) { e.preventDefault(); if (dlgOk) dlgOk(); } });
  function confirmBox(t, m, yes, ok) { openDlg('<h2>' + t + '</h2><p>' + m + '</p><div class="dlg__a"><button type="button" data-x>やめる</button><button type="button" class="btn" data-ok>' + yes + '</button></div>', function () { dlg.close(); ok(); }); }

  /* 予算・時間・目標日だけを変えて、その場で作り直す（送信はしない） */
  function edit(qid) {
    a = JSON.parse(JSON.stringify(st.res.a));
    openDlg(qHtml(E.Q[qid], false, '') + '<div class="dlg__a"><button type="button" data-x>やめる</button><button type="button" class="btn" data-ok>この条件で作り直す</button></div>', function () {
      if (!E.answered(a, qid)) return toast('選んでから押してください');
      var t = E.today(); if (E.diff(t, a.target) < 1) { if (qid !== 'ev') { dlg.close(); return toast('先に目標日を変更してください'); } return toast('明日以降の日付を選んでください'); }
      st.res.a = a; st.res.start = t; if (qid === 'ev') st.res.first = E.diff(st.res.first, t) > 0 && E.diff(P.target, t) > 0 ? t : st.res.first;
      save(); dlg.close(); renderRes(); toast('計画を作り直しました。チェックした記録は残っています');
    });
    dlgUpd();
  }
  function dlgUpd() { var b = $('[data-ok]', dlg), f = $('[data-q]', dlg); if (b && f) b.disabled = !E.answered(a, f.dataset.q); }
  dlg.addEventListener('change', function (e) { handleInput(e, dlg, dlgUpd); });
  dlg.addEventListener('input', function (e) { if (e.target.id === 'yen-in') handleInput(e, dlg, dlgUpd); });

  /* ==================== 画像保存 ==================== */
  /* 太字フォントの読み込みを待ってから描く（読み込めないときは端末のフォントで描く） */
  function saveImage() {
    var go = function () { go = function () { }; drawImage(); }; if (!document.fonts || !document.fonts.load) return go();
    document.fonts.load('900 40px "Akanuke JP"', '垢抜け0').then(function () { go(); }, function () { go(); }); setTimeout(function () { go(); }, 3000);
  }
  function drawImage() {
    var c = document.createElement('canvas'), x = c.getContext('2d'), Wd = 1080, H = 1920; c.width = Wd; c.height = H;
    var F = '"Akanuke JP","Hiragino Sans","Noto Sans JP","Yu Gothic",Meiryo,sans-serif', left = Math.max(0, E.diff(E.today(), P.target));
    function T(s, px, py, size, w, col, al) { x.font = w + ' ' + size + 'px ' + F; x.fillStyle = col; x.textAlign = al || 'left'; x.fillText(s, px, py); }
    function wrap(s, px, py, size, w, col, mw, lh, ml) { x.font = w + ' ' + size + 'px ' + F; x.fillStyle = col; x.textAlign = 'left'; var l = '', n = 0; for (var i = 0; i < s.length; i++) { if (x.measureText(l + s[i]).width > mw && '、。」）'.indexOf(s[i]) < 0) { if (++n >= ml) { x.fillText(l.slice(0, -1) + '…', px, py); return py + lh; } x.fillText(l, px, py); py += lh; l = ''; } l += s[i]; } x.fillText(l, px, py); return py + lh; }
    /* サイトと同じ見た目（太い黒フチ・ネオン・ぬれたつや・水滴）を canvas で描く */
    var K = '#14112b', N = ['#ffe600', '#00e5ff', '#b8ff2c'];
    function path(px, py, w, h, r) { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r); x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath(); }
    function box(px, py, w, h, r, fill, sh, wet) {
      if (sh) { path(px + sh, py + sh, w, h, r); x.fillStyle = K; x.fill(); }
      path(px, py, w, h, r); x.fillStyle = fill; x.fill();
      if (wet) { var g = x.createLinearGradient(0, py, 0, py + h); g.addColorStop(0, 'rgba(255,255,255,.8)'); g.addColorStop(.48, 'rgba(255,255,255,.1)'); g.addColorStop(.54, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.45)'); x.fillStyle = g; x.fill(); path(px + w * .1, py + h * .12, w * .3, h * .08, h); x.fillStyle = '#fff'; x.fill(); }
      path(px, py, w, h, r); x.strokeStyle = K; x.lineWidth = 7; x.stroke();
    }
    function drop(cx, cy, r) {
      function el(ex, ey, rx, ry, f, rot) { x.beginPath(); x.ellipse(ex, ey, rx, ry, rot || 0, 0, 7); x.fillStyle = f; x.fill(); }
      el(cx + r * .1, cy + r * .24, r, r * 1.1, 'rgba(0,58,82,.22)'); el(cx, cy, r, r * 1.1, 'rgba(141,245,240,.6)');
      var g = x.createLinearGradient(cx - r * .4, cy - r, cx + r * .2, cy + r); g.addColorStop(0, 'rgba(0,58,82,.34)'); g.addColorStop(.45, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(255,255,255,.85)'); el(cx, cy, r, r * 1.1, g); el(cx - r * .34, cy - r * .42, r * .27, r * .17, '#fff', -.55);
    }
    var i, j;
    x.fillStyle = '#fff'; x.fillRect(0, 0, Wd, H); x.fillStyle = 'rgba(20,17,43,.1)'; for (i = 20; i < Wd; i += 40) for (j = 20; j < H; j += 40) { x.beginPath(); x.arc(i, j, 2.8, 0, 7); x.fill(); }
    var gr = x.createLinearGradient(50, 50, 1030, 780); gr.addColorStop(0, '#00e5ff'); gr.addColorStop(1, '#b8ff2c'); box(50, 50, 970, 730, 60, gr, 12);
    x.save(); path(54, 54, 962, 722, 56); x.clip(); x.fillStyle = 'rgba(255,255,255,.24)'; for (i = -760; i < 1100; i += 88) { x.beginPath(); x.moveTo(i, 790); x.lineTo(i + 44, 790); x.lineTo(i + 794, 40); x.lineTo(i + 750, 40); x.fill(); }
    [[958, 118, 34], [900, 92, 13], [975, 205, 16], [596, 108, 22], [650, 150, 9], [92, 330, 17], [100, 610, 30], [150, 660, 11], [560, 250, 14], [600, 300, 7], [980, 420, 24], [955, 480, 9], [330, 640, 12], [560, 610, 20], [84, 440, 8]].forEach(function (d) { drop(d[0], d[1], d[2]); }); x.restore();
    box(90, 92, 440, 72, 36, '#fff', 6); T('垢抜けロードマップ', 310, 141, 36, 900, K, 'center'); T(evName(P.a) + 'まで残り', 95, 262, 42, 900, K);
    var ns = left > 99 ? 226 : 270; x.font = '900 ' + ns + 'px ' + F; x.lineJoin = 'round'; x.strokeStyle = '#fff'; x.lineWidth = 22; x.strokeText(String(left), 85, 520); T(String(left), 85, 520, ns, 900, K); var w = x.measureText(String(left)).width; T('日', 104 + w, 520, 72, 900, K);
    box(90, 610, 890, 44, 22, '#fff'); var sp = Math.max(1, E.diff(st.res.first, P.target)), pw = Math.max(44, Math.min(1, E.diff(st.res.first, E.today()) / sp) * 890); box(90, 610, pw, 44, 22, '#ff6bf0');
    T(md(st.res.first), 95, 715, 36, 900, K); T(md(P.target), 975, 715, 36, 900, K, 'right');
    box(50, 830, 480, 72, 22, '#ff6bf0', 6, true); T('最初に変えるべき3つ', 290, 880, 38, 900, K, 'center');
    P.top5.slice(0, 3).forEach(function (t, i) { var y = 932 + i * 124; box(50, y, 970, 104, 28, '#fff', 8); box(70, y + 17, 70, 70, 20, N[i], 0, true); T(String(i + 1), 105, y + 68, 46, 900, K, 'center'); T(t.label, 172, y + 70, 48, 900, K); });
    box(50, 1338, 480, 72, 22, '#ffe600', 6, true); T('今日から始める行動', 290, 1388, 38, 900, K, 'center'); box(50, 1440, 970, 352, 36, '#fff', 10); 
    x.font = '900 40px ' + F; var ls = P.today3.map(function (t) { return Math.min(2, Math.ceil(x.measureText(t.title).width / 820)); }), tot = ls.reduce(function (n, v) { return n + v * 48; }, 0), gap = Math.min(48, (352 - 40 - tot) / 2), y = 1440 + (352 - tot - gap * 2) / 2 + 38;
    P.today3.forEach(function (t) { box(86, y - 36, 42, 42, 12, '#b8ff2c'); y = wrap(t.title, 156, y, 40, 900, K, 820, 48, 2) + gap; });
    T(CFG.instagramName || '', 540, 1864, 36, 900, K, 'center');
    var img = CFG.showCharacter === false ? null : new Image();
    function done() {
      var u = c.toDataURL('image/png');
      openDlg('<h2>結果の画像</h2><p>画像を長押し、または下のボタンで保存できます。</p><img class="dlg__img" alt="垢抜けロードマップの結果画像" src="' + u + '"><div class="dlg__a"><button type="button" data-x>閉じる</button><a class="btn" download="akanuke-roadmap.png" href="' + u + '">画像を保存</a></div>');
    }
    if (!img) return done();
    img.onload = function () { x.save(); x.beginPath(); x.rect(0, 0, Wd, 606); x.clip(); x.drawImage(img, 610, 122, 380, 497); x.restore(); try { done(); } catch (e) { toast('画像を作れませんでした。スクリーンショットをお使いください'); } };
    img.onerror = done; img.src = './char.webp';
  }

  /* ==================== 起動 ==================== */
  S.onChange = null;
  if (/^http/.test(location.protocol)) S.flush();
  var lastDay = E.today();
  document.addEventListener('visibilitychange', function () { if (!document.hidden && E.today() !== lastDay) { lastDay = E.today(); if (!$('#scr-res').hidden) renderRes(); else if (!$('#scr-top').hidden) renderTop(); } });
  applyChar(document);
  if (location.hash === '#result' && st.res) { renderRes(); show('scr-res'); } else renderTop();
})();
