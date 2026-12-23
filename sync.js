/* =========================================================
   sync.js ― 回答データの送信（Google Apps Script あて）
   ・送るのは診断が完了したときの1回だけ。再計算や進捗チェックは送りません
   ・サーバーから { ok:true } が返ったときだけ「保存できた」と判定します
   ・失敗したら端末に控えておき、次に開いたときなどに同じ診断IDで送り直します
     （サーバー側で同じIDは1件にまとめるので、二重には増えません）
   ========================================================= */
(function (g) {
  'use strict';
  var CFG = g.APP_CONFIG || {}, KEY = 'akanuke-roadmap-queue', OFF = 'akanuke-roadmap-nosend';
  var KEEP_DAYS = 14, MAX_TRY = 12, running = false, timer = null;

  function read(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function write(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  var mem = null;                                   /* localStorage が使えない環境用 */
  function queue() { return mem || read(KEY, []); }
  function save(q) { if (!write(KEY, q.length ? q : null)) mem = q; }

  function url() { var u = (CFG.endpointUrl || '').trim(); return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(u) ? u : ''; }
  function newId() {
    if (g.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  /* 本文を文字列で送ると Content-Type が text/plain になり、
     事前確認(プリフライト)なしで送れて、返事の JSON も読み取れる */
  function post(body) {
    var ctl = g.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 30000);
    return fetch(url(), { method: 'POST', body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .finally(function () { clearTimeout(t); });
  }

  function flush() {
    if (running || !url() || isOff()) return Promise.resolve();
    var now = Date.now(), q = queue().filter(function (x) { return now - x.at < KEEP_DAYS * 864e5 && x.n < MAX_TRY; });
    save(q); if (!q.length) return Promise.resolve();
    running = true; var item = q[0]; item.n++; save(q);
    var body = {}; for (var k in item.body) body[k] = item.body[k]; body.retry = item.n - 1;
    return post(body).then(function (r) {
      if (r && r.ok === true) return 'saved';
      if (r && (r.code === 'invalid')) { if (g.console) console.warn('[sync] 受け付けられない内容でした', r.detail || ''); return 'drop'; }
      return 'later';                               /* busy / limit / version / server */
    }, function () { return 'later'; }).then(function (res) {
      running = false;
      var rest = queue();
      if (res !== 'later') { rest = rest.filter(function (x) { return x.body.id !== item.body.id; }); save(rest); if (SYNC.onChange) SYNC.onChange(item.body.id, res); if (rest.length) return flush(); }
      else schedule(item.n);
    });
  }
  function schedule(n) { clearTimeout(timer); timer = setTimeout(flush, Math.min(300, 5 * Math.pow(2, n - 1)) * 1000 * (1 + Math.random() * .5)); }

  function isOff() { return read(OFF, false) === true; }
  function submit(body) {
    if (!url() || isOff()) return false;
    var q = queue(); if (!q.some(function (x) { return x.body.id === body.id; })) q.push({ at: Date.now(), n: 0, body: body });
    save(q); flush(); return true;
  }
  /* 送信済みの回答を消す。保存先で消えたことを確認できたときだけ true */
  function remove(id) {
    save(queue().filter(function (x) { return x.body.id !== id; }));
    if (!url()) return Promise.resolve(false);
    return post({ v: 1, action: 'delete', id: id }).then(function (r) { return !!(r && r.ok === true); }, function () { return false; });
  }

  var SYNC = { enabled: function () { return !!url(); }, isOff: isOff, setOff: function (b) { write(OFF, b ? true : null); if (b) save([]); }, newId: newId, submit: submit, flush: flush, remove: remove,
    pending: function (id) { return queue().some(function (x) { return x.body.id === id; }); }, onChange: null };
  g.SYNC = SYNC;
  if (g.addEventListener) { g.addEventListener('online', flush); g.addEventListener('load', function () { setTimeout(flush, 1500); }); }
})(window);
