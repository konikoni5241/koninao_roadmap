/* =========================================================
   config.js ― 運営者が書きかえる設定はこのファイルだけ
   ========================================================= */
window.APP_CONFIG = {
  /* ★必ず設定：Apps Script の「ウェブアプリのURL」（末尾が /exec のもの）
     空のままだと、回答は一切送信されず、診断だけが動きます。 */
  endpointUrl: '',

  /* Instagram（空にするとフォローボタンが消えます） */
  instagramUrl: 'https://www.instagram.com/koninao_52chan/',
  instagramName: '垢抜け関西人',

  /* ★必ず確認：プライバシー案内に表示する運営者名と連絡先 */
  operatorName: '垢抜け関西人',
  contactLabel: 'InstagramのDM',
  contactUrl: 'https://www.instagram.com/koninao_52chan/',

  /* 回答データの保存期間（か月）。スプレッドシート「データ定義・設定」の値とそろえる */
  retentionMonths: 24,

  /* キャラクター画像を出すかどうか */
  showCharacter: true,

  /* 専門診断サイトへのリンク。url が空のものは表示されません */
  relatedSites: {
    skin:    { title: '肌タイプ診断', url: '' },
    hair:    { title: '髪型診断', url: '' },
    fashion: { title: 'ファッション診断', url: '' }
  },

  /* 新学期・夏休みの基準日（月-日）。ユーザーは画面で変更できます */
  baseDates: { newterm: ['04-08', '09-01'], summer: ['07-20'] }
};
