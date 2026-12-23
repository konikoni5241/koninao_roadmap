/* =========================================================
   data.js ― 設問・選択肢・カテゴリー（文言はここで変更）
   ・id は集計に使う番号です。公開後は変えないでください（label は変更OK）
   ・設問や選択肢を変えたら QUESTION_VERSION を上げ、
     tools/export-definition.html で Definition.gs を作り直してください
   ========================================================= */
(function (g) {
  'use strict';
  var D = {};
  D.QUESTION_VERSION = 'q1.0';
  D.LOGIC_VERSION = 'l1.0';

  /* ---------- 10の評価領域 ---------- */
  D.CATEGORIES = [
    { id: 'skin',    label: 'スキンケア' },
    { id: 'hair',    label: '髪型・ヘアセット' },
    { id: 'brow',    label: '眉毛' },
    { id: 'clean',   label: '清潔感・身だしなみ' },
    { id: 'fashion', label: 'ファッション' },
    { id: 'body',    label: '体型・運動' },
    { id: 'posture', label: '姿勢・表情' },
    { id: 'talk',    label: '会話・コミュニケーション' },
    { id: 'love',    label: '恋愛行動' },
    { id: 'habit',   label: '自信・継続習慣' }
  ];

  D.STEPS = ['目標', '基本情報', '理想の自分', '悩み', '今の習慣', '予算・時間', '会話・恋愛'];

  function o(id, label, x) { var r = { id: id, label: label }; if (x) for (var k in x) r[k] = x[k]; return r; }

  /* ---------- 設問 ----------
     type: event / single / multi / scale(0〜10) / budget
     from: 別の設問で選んだ選択肢だけを表示する
     only: 「特になし」のように、ほかと同時に選べない選択肢
     group: 条件分岐の追加質問。core:true は悩みが多いときも必ず聞く質問   */
  D.QUESTIONS = [
    { id: 'ev', type: 'event', text: 'いつまでに垢抜けたい？', options: [
      o('valentine', '次のバレンタイン'), o('newterm', '新学期・新生活'), o('summer', '夏休み・夏のイベント'), o('xmas', '次のクリスマス'),
      o('m1', '1ヶ月後'), o('m3', '3ヶ月後'), o('m6', '6ヶ月後'), o('y1', '1年後'), o('custom', '自分で目標日を設定') ] },

    { id: 'q1', type: 'single', text: '年齢を教えてください', options: [
      o('a1', '12〜15歳'), o('a2', '16〜18歳'), o('a3', '19〜22歳'), o('a4', '23〜29歳'), o('a5', '30歳以上') ] },
    { id: 'q2', type: 'single', text: '今の恋愛の状況は？', options: [
      o('crush', '好きな人がいる'), o('interest', '気になっている人がいる'), o('want', '彼女が欲しい'), o('self', '恋愛より先に自分磨きをしたい'), o('other', 'その他') ] },
    { id: 'q3', type: 'scale', text: '自分の見た目に、今どのくらい自信がある？', lo: 'まったくない', hi: 'かなりある' },
    { id: 'q4', type: 'single', text: '今の自分磨きのレベルは？', options: [
      o('none', '何もしていない'), o('unsure', '興味はあるけど、何から始めるかわからない'), o('little', '少しだけ取り組んでいる'), o('some', 'ある程度取り組んでいる'), o('hard', 'かなり力を入れている') ] },

    { id: 'q5', type: 'multi', text: '目標の日までに、どうなりたい？', options: [
      o('skin', '肌をきれいにしたい'), o('clean', '清潔感を高めたい'), o('hair', '自分に似合う髪型を見つけたい'), o('face', '顔の印象を良くしたい'), o('style', 'おしゃれになりたい'),
      o('body', '体型や姿勢を改善したい'), o('talk', '女子と自然に話せるようになりたい'), o('approach', '好きな人にアプローチしたい'), o('conf', '自分に自信を持ちたい'), o('total', '総合的に垢抜けたい') ] },
    { id: 'q6', type: 'single', from: 'q5', text: 'その中で、いちばん優先したい目標は？' },
    { id: 'q7', type: 'single', text: '目標の日に、どんな状態になっていたい？', options: [
      o('talk', '自信を持って好きな人と話せる'), o('date', 'デートに誘える'), o('noticed', '周囲に変化を気づいてもらえる'), o('photo', '写真に写ることが楽しみになる'),
      o('mystyle', '自分に似合う服や髪型がわかる'), o('conf', '自分に自信が持てる'), o('other', 'その他') ] },

    { id: 'q8', type: 'multi', text: '今、特に気になっていることは？', options: [
      o('acne', 'ニキビ'), o('pore', '毛穴・いちご鼻'), o('dry', '乾燥・テカリ'), o('red', '肌の赤み'), o('hair', '髪型'), o('brow', '眉毛'), o('beard', '青髭・ムダ毛'), o('puffy', '顔のむくみ'),
      o('clothes', '服装'), o('body', '体型'), o('posture', '姿勢'), o('smell', '口臭・体臭'), o('talk', '女子との会話'), o('conf', '自分への自信'), o('other', 'その他') ] },
    { id: 'q9', type: 'single', from: 'q8', text: 'その中で、いちばん改善したい悩みは？' },
    { id: 'q10', type: 'scale', text: 'その悩みは、どのくらい気になる？', lo: '少しだけ', hi: 'かなり気になる' },

    /* --- 条件分岐：肌 --- */
    { id: 'sk1', type: 'multi', group: 'skin', need: 'acne', text: 'ニキビはどこにできやすい？', options: [o('fore', 'おでこ'), o('nose', '鼻'), o('cheek', '頬'), o('chin', 'あご・口まわり'), o('back', '背中・胸')] },
    { id: 'sk2', type: 'single', group: 'skin', need: 'acne', text: 'どのくらい前から続いている？', options: [o('m1', '1ヶ月以内'), o('m6', '1〜6ヶ月'), o('y1', '半年〜1年'), o('y1p', '1年以上')] },
    { id: 'sk3', type: 'single', group: 'skin', core: true, text: '今のスキンケアは？', options: [o('none', '何もしていない'), o('wash', '洗顔だけ'), o('some', '洗顔と、たまに保湿'), o('daily', '洗顔と保湿を毎日')] },
    { id: 'sk4', type: 'single', group: 'skin', core: true, need: ['acne', 'red'], text: '赤み・痛み・炎症はある？', options: [o('no', '特にない'), o('mild', '少し赤い'), o('pain', '痛み・腫れ・膿がある')] },
    { id: 'sk5', type: 'single', group: 'skin', need: ['acne', 'red'], text: '皮膚科に相談したことは？', options: [o('now', '今通っている'), o('past', '前に行ったことがある'), o('never', '行ったことがない')] },
    /* --- 髪型 --- */
    { id: 'hr1', type: 'single', group: 'hair', text: '美容室・理容室に行く頻度は？', options: [o('m1', '月1回くらい'), o('m2', '2ヶ月に1回くらい'), o('m3', '3ヶ月以上あく'), o('home', 'ほぼ行かない・家で切る')] },
    { id: 'hr2', type: 'single', group: 'hair', core: true, text: '普段、髪をセットしている？', options: [o('no', 'していない'), o('some', 'たまにする'), o('fail', 'するけど上手くいかない'), o('yes', '毎日していて慣れている')] },
    { id: 'hr3', type: 'single', group: 'hair', core: true, text: '似合う髪型はわかる？', options: [o('no', 'わからない'), o('vague', 'なんとなく'), o('yes', 'わかっている')] },
    { id: 'hr4', type: 'single', group: 'hair', text: '朝、セットに使える時間は？', options: [o('t0', 'ほぼない'), o('t3', '3分くらい'), o('t5', '5分くらい'), o('t10', '10分以上')] },
    { id: 'hr5', type: 'single', group: 'hair', text: '髪型の校則・職場のルールは？', options: [o('strict', '厳しい（整髪料や長さの制限あり）'), o('mild', '少しある'), o('free', 'ほぼ自由')] },
    /* --- 眉毛 --- */
    { id: 'br1', type: 'single', group: 'brow', core: true, text: '眉毛を整えたことは？', options: [o('never', 'ない'), o('fail', 'あるけど失敗した'), o('some', 'たまに整える'), o('reg', '定期的に整えている')] },
    { id: 'br2', type: 'single', group: 'brow', text: '普段のケア方法は？', options: [o('none', '何もしていない'), o('scissor', 'はさみ・コーム'), o('shaver', 'シェーバー・カミソリ'), o('tweezer', '毛抜き')] },
    { id: 'br3', type: 'single', group: 'brow', text: '眉毛サロンの利用は？', options: [o('ok', '行ってみたい'), o('no', '行く予定はない・難しい'), o('unk', 'まだわからない')] },
    /* --- ファッション --- */
    { id: 'fa1', type: 'single', group: 'fashion', text: '普段の服装は？', options: [o('sporty', 'ジャージ・部活の服が多い'), o('family', '家族が買った服が多い'), o('simple', '無難でシンプル'), o('trend', '自分で選んで楽しんでいる')] },
    { id: 'fa2', type: 'single', group: 'fashion', core: true, text: '自分に似合う服はわかる？', options: [o('no', 'わからない'), o('vague', 'なんとなく'), o('yes', 'わかっている')] },
    { id: 'fa3', type: 'single', group: 'fashion', core: true, text: '服選びでいちばん困ることは？', options: [o('match', '合わせ方がわからない'), o('size', 'サイズ感がわからない'), o('buy', '何を買えばいいかわからない'), o('few', '服が少ない'), o('none', '特にない')] },
    { id: 'fa4', type: 'single', group: 'fashion', text: '服に使えるお金は、月にどのくらい？', options: [o('b0', 'ほぼない'), o('b2', '2,000円くらいまで'), o('b5', '5,000円くらいまで'), o('b10', '5,000円以上')] },
    /* --- 体型 --- */
    { id: 'bo1', type: 'single', group: 'body', core: true, text: '今の運動習慣は？', options: [o('none', 'ほぼない'), o('pe', '体育・通学くらい'), o('club', '部活やスポーツをしている'), o('self', '自主的に筋トレや運動をしている')] },
    { id: 'bo2', type: 'single', group: 'body', text: '改善したいことに近いのは？', options: [o('muscle', '筋肉をつけたい'), o('stamina', '体力をつけたい'), o('weight', '体重が気になる'), o('meal', '食生活を整えたい')] },
    { id: 'bo3', type: 'single', group: 'body', text: '運動に使える時間は、1回どのくらい？', options: [o('t5', '5分'), o('t15', '15分'), o('t30', '30分'), o('t60', '1時間以上')] },
    /* --- 会話・恋愛 --- */
    { id: 'lv1', type: 'multi', group: 'talk', core: true, text: '当てはまるものは？', options: [o('start', '話しかけるのが苦手'), o('keep', '会話が続かない'), o('dm', 'LINE・DMが苦手'), o('ask', 'デートに誘えない'), o('none', 'どれも当てはまらない', { only: true })] },
    { id: 'lv2', type: 'single', group: 'talk', text: 'どの段階で困っている？', options: [o('nomeet', '話す機会がない'), o('hello', 'あいさつくらいはする'), o('chat', 'たまに話す・連絡する'), o('close', '仲はいいが、その先に進めない')] },
    /* --- 青髭 --- */
    { id: 'be1', type: 'single', group: 'beard', text: 'ヒゲ・ムダ毛の処理は？', options: [o('none', '何もしていない'), o('razor', 'カミソリ'), o('electric', '電気シェーバー'), o('sore', '剃ると肌が荒れる')] },

    { id: 'q11', type: 'multi', text: '今、取り組んでいることは？', options: [
      o('skin', '洗顔・保湿'), o('hair', 'ヘアセット'), o('brow', '眉毛の手入れ'), o('train', '筋トレ・運動'), o('fashion', 'ファッション'), o('talk', '会話の練習'), o('none', '特に何もしていない', { only: true }) ] },
    { id: 'q12', type: 'multi', text: '思うように進まない理由は？', options: [
      o('what', '何から始めればいいかわからない'), o('fit', '自分に合う方法がわからない'), o('money', 'お金がない'), o('time', '時間がない'), o('keep', '継続できない'), o('info', '情報が多すぎる'), o('effect', '効果が感じられない'), o('other', 'その他') ] },
    { id: 'q13a', type: 'single', text: '普段の睡眠時間は？', options: [o('s5', '6時間未満'), o('s6', '6〜7時間'), o('s7', '7〜8時間'), o('s8', '8時間以上')] },
    { id: 'q13b', type: 'single', text: '体を動かす習慣は？', options: [o('none', 'ほとんどない'), o('w1', '週1〜2日'), o('w3', '週3日以上')] },
    { id: 'q13c', type: 'single', text: '歯みがき・入浴・爪切りなどは？', options: [o('good', 'だいたいできている'), o('mid', 'たまに抜ける'), o('bad', '抜けることが多い')] },

    { id: 'q14', type: 'budget', text: '自分磨きに使えるお金は、月にいくら？', options: [
      o('y0', '0円', { yen: 0 }), o('y1', '1,000円未満', { yen: 500 }), o('y2', '1,000〜3,000円', { yen: 2000 }), o('y3', '3,000〜5,000円', { yen: 4000 }),
      o('y4', '5,000〜10,000円', { yen: 7500 }), o('y5', '10,000〜20,000円', { yen: 15000 }), o('y6', '20,000円以上', { yen: 20000 }), o('free', '自由に金額を設定') ] },
    { id: 'q15', type: 'single', text: '1日に使える時間は？', options: [
      o('t5', '5分', { min: 5 }), o('t10', '10分', { min: 10 }), o('t15', '15分', { min: 15 }), o('t30', '30分', { min: 30 }), o('t60', '1時間', { min: 60 }), o('t90', '1時間以上', { min: 90 }) ] },
    { id: 'q16', type: 'single', text: '続けられそうなペースは？', options: [
      o('d7', '毎日', { days: 7 }), o('d4', '週3〜4日', { days: 4 }), o('we', '週末中心', { days: 2 }), o('ir', '不定期', { days: 2 }) ] },
    { id: 'q17', type: 'multi', text: '気をつけたい制約は？', options: [
      o('school', '校則'), o('club', '部活動'), o('job', 'アルバイト'), o('home', '家庭のルール'), o('money', 'お金'), o('time', '時間'), o('other', 'その他'), o('none', '特になし', { only: true }) ] },

    { id: 'q18', type: 'scale', text: '女子と話すことに、どのくらい自信がある？', lo: 'まったくない', hi: 'かなりある' },
    { id: 'q19', type: 'single', text: 'いちばん苦手なことは？', options: [
      o('start', '自分から話しかける'), o('keep', '会話を続ける'), o('dm', 'LINE・DM'), o('ask', 'デートに誘う'), o('conf', '自分に自信を持つ'), o('none', '特にない') ] },
    { id: 'q20', type: 'single', text: 'これから、どのくらい頑張りたい？', options: [
      o('easy', '無理せず少しずつ'), o('steady', 'できる範囲で継続したい'), o('serious', '本気で取り組みたい') ] }
  ];

  /* ---------- 条件分岐：どの悩み・最優先目標で追加質問を出すか ---------- */
  D.GROUPS = {
    skin:    { title: '肌について、もう少しだけ',       concerns: ['acne', 'pore', 'dry', 'red'], goals: ['skin'] },
    hair:    { title: '髪型について、もう少しだけ',     concerns: ['hair'],    goals: ['hair'] },
    brow:    { title: '眉毛について、もう少しだけ',     concerns: ['brow'],    goals: [] },
    beard:   { title: 'ヒゲ・ムダ毛について',           concerns: ['beard'],   goals: [] },
    fashion: { title: '服装について、もう少しだけ',     concerns: ['clothes'], goals: ['style'] },
    body:    { title: '体型・運動について',             concerns: ['body'],    goals: ['body'] },
    talk:    { title: '会話・恋愛について',             concerns: ['talk'],    goals: ['talk', 'approach'] }
  };

  /* ---------- 画面の並び（1画面に出す設問） ---------- */
  D.PAGES = [
    { step: 0, qs: ['ev'], sub: 'ここから逆算して計画を作ります。' },
    { step: 1, qs: ['q1'] }, { step: 1, qs: ['q2'] }, { step: 1, qs: ['q3'], sub: '今の感覚でOK。点数の良し悪しは関係ありません。' }, { step: 1, qs: ['q4'] },
    { step: 2, qs: ['q5'], sub: 'いくつでも選べます。' }, { step: 2, qs: ['q6'] }, { step: 2, qs: ['q7'] },
    { step: 3, qs: ['q8'], sub: 'いくつでも選べます。' }, { step: 3, qs: ['q9'] }, { step: 3, qs: ['q10'] },
    { step: 3, group: 'skin' }, { step: 3, group: 'hair' }, { step: 3, group: 'brow' }, { step: 3, group: 'beard' }, { step: 3, group: 'fashion' }, { step: 3, group: 'body' }, { step: 3, group: 'talk' },
    { step: 4, qs: ['q11'], sub: 'いくつでも選べます。' }, { step: 4, qs: ['q12'], sub: 'いくつでも選べます。' }, { step: 4, qs: ['q13a', 'q13b', 'q13c'], title: '普段の生活について' },
    { step: 5, qs: ['q14'], sub: '家族に出してもらっている分は含めなくてOKです。' }, { step: 5, qs: ['q15'], sub: '忙しい日でも使える時間で選ぶと続きやすいです。' }, { step: 5, qs: ['q16'] }, { step: 5, qs: ['q17'], sub: 'いくつでも選べます。' },
    { step: 6, qs: ['q18'] }, { step: 6, qs: ['q19'] }, { step: 6, qs: ['q20'], sub: '計画の量をこの答えに合わせます。' }
  ];

  g.APP_DATA = D;
  if (typeof module !== 'undefined') module.exports = D;
})(typeof window !== 'undefined' ? window : globalThis);
