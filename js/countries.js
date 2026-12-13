"use strict";
/*
 * 検索の条件に使う国籍の一覧と、入力された文字から国を探す処理(通信しない、テスト対象)。
 * id はWikidataの国のID。p27 は Wikidata の国籍(P27)で絞り込むときに使うID(どれかに当たればよい)。
 * イングランドなどの選手は、Wikidataではほとんどが国籍「イギリス」(Q145)なので、両方で探す。
 */
(function () {
  const S = (window.Sebango = window.Sebango || {});

  /**
   * @typedef {Object} Country
   * @property {string} id        WikidataのID(一覧の中で重ならない)
   * @property {string} ja        画面に出す名前
   * @property {string} en        英語の名前
   * @property {string[]} p27     国籍(P27)で絞り込むときのID
   * @property {string[]} [aliases] ほかの呼び方(正式名など)
   */

  /** [id, 日本語, 英語, ほかの呼び方, 絞り込みに使うID(省略時は id)]。並びは下で整えるので順不同 */
  const RAW = [
    ["Q17", "日本", "Japan", ["にっぽん"]],
    ["Q252", "インドネシア", "Indonesia"],
    ["Q796", "イラク", "Iraq"],
    ["Q794", "イラン", "Iran"],
    ["Q878", "アラブ首長国連邦", "United Arab Emirates", ["UAE"]],
    ["Q414", "アルゼンチン", "Argentina"],
    ["Q262", "アルジェリア", "Algeria"],
    ["Q30", "アメリカ", "United States", ["アメリカ合衆国", "米国", "USA"]],
    ["Q189", "アイスランド", "Iceland"],
    ["Q27", "アイルランド", "Ireland", ["Republic of Ireland"]],
    ["Q145", "イギリス", "United Kingdom", ["英国", "UK"]],
    ["Q21", "イングランド", "England", [], ["Q145", "Q21"]],
    ["Q38", "イタリア", "Italy"],
    ["Q212", "ウクライナ", "Ukraine"],
    ["Q265", "ウズベキスタン", "Uzbekistan"],
    ["Q77", "ウルグアイ", "Uruguay"],
    ["Q25", "ウェールズ", "Wales", [], ["Q145", "Q25"]],
    ["Q736", "エクアドル", "Ecuador"],
    ["Q79", "エジプト", "Egypt"],
    ["Q408", "オーストラリア", "Australia"],
    ["Q40", "オーストリア", "Austria"],
    ["Q55", "オランダ", "Netherlands", ["Holland"]],
    ["Q117", "ガーナ", "Ghana"],
    ["Q846", "カタール", "Qatar"],
    ["Q16", "カナダ", "Canada"],
    ["Q1009", "カメルーン", "Cameroon"],
    ["Q41", "ギリシャ", "Greece", ["ギリシア"]],
    ["Q224", "クロアチア", "Croatia"],
    ["Q884", "韓国", "South Korea", ["大韓民国", "Korea Republic"]],
    ["Q1008", "コートジボワール", "Ivory Coast", ["Côte d'Ivoire"]],
    ["Q800", "コスタリカ", "Costa Rica"],
    ["Q739", "コロンビア", "Colombia"],
    ["Q851", "サウジアラビア", "Saudi Arabia"],
    ["Q766", "ジャマイカ", "Jamaica"],
    ["Q39", "スイス", "Switzerland"],
    ["Q34", "スウェーデン", "Sweden"],
    ["Q22", "スコットランド", "Scotland", [], ["Q145", "Q22"]],
    ["Q29", "スペイン", "Spain"],
    ["Q214", "スロバキア", "Slovakia"],
    ["Q215", "スロベニア", "Slovenia"],
    ["Q1041", "セネガル", "Senegal"],
    ["Q403", "セルビア", "Serbia"],
    ["Q869", "タイ", "Thailand", ["タイ王国"]],
    ["Q213", "チェコ", "Czech Republic", ["チェコ共和国", "Czechia"]],
    ["Q148", "中国", "China", ["中華人民共和国", "People's Republic of China"]],
    ["Q948", "チュニジア", "Tunisia"],
    ["Q298", "チリ", "Chile"],
    ["Q35", "デンマーク", "Denmark"],
    ["Q183", "ドイツ", "Germany"],
    ["Q43", "トルコ", "Turkey", ["Türkiye"]],
    ["Q1033", "ナイジェリア", "Nigeria"],
    ["Q20", "ノルウェー", "Norway", ["ノルウェー王国"]],
    ["Q733", "パラグアイ", "Paraguay"],
    ["Q28", "ハンガリー", "Hungary"],
    ["Q33", "フィンランド", "Finland"],
    ["Q155", "ブラジル", "Brazil"],
    ["Q142", "フランス", "France"],
    ["Q219", "ブルガリア", "Bulgaria"],
    ["Q881", "ベトナム", "Vietnam"],
    ["Q717", "ベネズエラ", "Venezuela"],
    ["Q419", "ペルー", "Peru"],
    ["Q31", "ベルギー", "Belgium"],
    ["Q36", "ポーランド", "Poland"],
    ["Q225", "ボスニア・ヘルツェゴビナ", "Bosnia and Herzegovina"],
    ["Q750", "ボリビア", "Bolivia"],
    ["Q45", "ポルトガル", "Portugal"],
    ["Q26", "北アイルランド", "Northern Ireland", [], ["Q145", "Q26"]],
    ["Q423", "北朝鮮", "North Korea", ["朝鮮民主主義人民共和国"]],
    ["Q912", "マリ", "Mali", ["マリ共和国"]],
    ["Q258", "南アフリカ", "South Africa", ["南アフリカ共和国"]],
    ["Q96", "メキシコ", "Mexico"],
    ["Q1028", "モロッコ", "Morocco"],
    ["Q218", "ルーマニア", "Romania"],
    ["Q159", "ロシア", "Russia"],
  ];

  /** 漢字の名前の読み(一覧を五十音順に並べるため) */
  const YOMI = { Q884: "カンコク", Q148: "チュウゴク", Q423: "キタチョウセン", Q26: "キタアイルランド", Q258: "ミナミアフリカ" };

  const collator = new Intl.Collator("ja");

  /** @type {Country[]} 日本を先頭に、あとは五十音順 */
  const COUNTRIES = RAW.map(([id, ja, en, aliases, p27]) => ({
    id: /** @type {string} */ (id),
    ja: /** @type {string} */ (ja),
    en: /** @type {string} */ (en),
    p27: /** @type {string[]} */ (p27 || [id]),
    aliases: /** @type {string[]} */ (aliases || []),
  })).sort((a, b) => {
    if (a.id === "Q17" || b.id === "Q17") return a.id === "Q17" ? -1 : 1;
    return collator.compare(YOMI[a.id] || a.ja, YOMI[b.id] || b.ja);
  });

  /** 比べるための形にする(全角半角・大文字小文字・ひらがなとカタカナ・空白と記号の違いをなくす) */
  function normCountry(text) {
    return String(text || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60))
      .replace(/[\s・'’.\-]/g, "");
  }

  /**
   * 入力された文字に当たる国を返す(日本語名・英語名・ほかの呼び方のどれかと一致)。
   * @param {string} text
   * @returns {Country|null}
   */
  function findCountry(text) {
    const key = normCountry(text);
    if (!key) return null;
    return COUNTRIES.find((c) => [c.ja, c.en].concat(c.aliases || []).some((name) => normCountry(name) === key)) || null;
  }

  /**
   * @param {string|null|undefined} id
   * @returns {Country|null}
   */
  function findCountryById(id) {
    return COUNTRIES.find((c) => c.id === id) || null;
  }

  S.countries = { COUNTRIES, findCountry, findCountryById };
})();
