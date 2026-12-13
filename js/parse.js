"use strict";
/*
 * APIのレスポンスを画面用のデータに変換する処理。
 * 通信はしない(テストしやすくするため)。
 */
(function () {
  const S = (window.Sebango = window.Sebango || {});

  const WIKIDATA_ENTITY = "http://www.wikidata.org/entity/";

  /** @param {string} uri @returns {string} "Q123" の形のID */
  function entityId(uri) {
    return String(uri || "").replace(WIKIDATA_ENTITY, "");
  }

  /** "2005-01-01T00:00:00Z" → 2005。読めないときは null */
  function yearOf(value) {
    const m = /^(-?\d{1,4})-/.exec(String(value || ""));
    return m ? Number(m[1]) : null;
  }

  /** SPARQLの1行から値を取り出す */
  function val(binding, key) {
    return binding && binding[key] ? binding[key].value : null;
  }

  function bindingsOf(resp) {
    return resp && resp.results && Array.isArray(resp.results.bindings)
      ? resp.results.bindings
      : [];
  }

  /**
   * Wikidataの全文検索(list=search)の結果から、選手IDを順番通りに取り出す。
   * @returns {string[]}
   */
  function parseSearchIds(resp) {
    const list = resp && resp.query && Array.isArray(resp.query.search) ? resp.query.search : [];
    return list.map((r) => r.title).filter((t) => /^Q\d+$/.test(t));
  }

  // ---------- 検索の条件 ----------

  const FOOTBALLER = "Q937857"; // 職業: サッカー選手
  const FOOTBALL = "Q2736"; // 競技: サッカー
  /** チームの候補にする種類(P31)。クラブ・男子/女子チーム・代表・スポーツクラブなど */
  const TEAM_TYPES = ["Q476028", "Q103229495", "Q28140340", "Q15944511", "Q6979593", "Q135408445", "Q1194951", "Q847017", "Q20639856"];

  /** 検索語から、検索の命令として読まれる文字(" * : \ や、語の先頭の - ! など)を除き、空白をまとめる */
  function cleanSearchText(text) {
    return String(text || "")
      .replace(/["*:\\~()[\]{}|<>?]/g, " ")
      .replace(/(^|\s)[-!+]+/g, "$1")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
  }

  /**
   * 選手を探す全文検索の文字列を作る。名前・国籍・所属チームのうち、あるものだけ条件にする。
   * @param {string} name       空でもよい(チームだけで探すとき)
   * @param {string[]} [countryIds] 国籍(P27)。どれかに当たればよい
   * @param {string|null} [teamId]  所属チーム(P54)
   * @returns {string}
   */
  function playerSearchQuery(name, countryIds, teamId) {
    const parts = [cleanSearchText(name), "haswbstatement:P106=" + FOOTBALLER];
    const countries = (countryIds || []).filter((id) => /^Q\d+$/.test(id));
    if (countries.length) parts.push("haswbstatement:" + countries.map((id) => "P27=" + id).join("|"));
    if (teamId && /^Q\d+$/.test(teamId)) parts.push("haswbstatement:P54=" + teamId);
    return parts.filter(Boolean).join(" ");
  }

  /**
   * チームの候補を探す全文検索の文字列を作る。競技がサッカー(P641)で、種類(P31)がクラブ・チーム・代表のものに絞る。
   * 2つ作る: 入力の途中でも当たるよう最後の語に * を付けたもの(「バルセ」「Manchester Unit」はこちらでしか当たらない)と、
   * 付けないもの(「日本代表」「鹿島アントラーズ」は * を付けると当たらない)。両方で探して結果を合わせる。
   * @param {string} text
   * @returns {string[]} [* 付き, * なし]。探す文字がないときは空
   */
  function teamSearchQueries(text) {
    const words = cleanSearchText(text);
    if (!words) return [];
    const filter = " haswbstatement:P641=" + FOOTBALL + " haswbstatement:" + TEAM_TYPES.map((id) => "P31=" + id).join("|");
    return [words + "*" + filter, words + filter];
  }

  /**
   * いくつかの検索結果のIDを、前の結果を優先して重なりなく合わせる
   * @param {string[][]} lists
   * @param {number} limit
   * @returns {string[]}
   */
  function mergeIds(lists, limit) {
    const out = [];
    for (const list of lists) for (const id of list) if (!out.includes(id) && out.length < limit) out.push(id);
    return out;
  }

  /**
   * @typedef {Object} TeamOption
   * @property {string} id
   * @property {string} label        日本語の名前(なければ英語など)
   * @property {string} description  説明(「日本のサッカークラブ」など)。同じ名前のチームを見分けるため
   */

  /**
   * チームの検索結果(IDの順)と、wbgetentities の名前・説明から候補を作る。
   * 名前が取れないものは除く。同じ名前が2つ以上あるときは、名前にIDを付けて区別する。
   * @param {string[]} ids
   * @param {any} entitiesResp wbgetentities(props=labels|descriptions)のレスポンス
   * @returns {TeamOption[]}
   */
  function parseTeamOptions(ids, entitiesResp) {
    const entities = (entitiesResp && entitiesResp.entities) || {};
    const pick = (map) => {
      if (!map || typeof map !== "object") return "";
      const v = map.ja || map.en || Object.values(map)[0];
      return v && typeof v.value === "string" ? v.value : "";
    };
    const list = [];
    for (const id of ids) {
      const e = entities[id];
      if (!e || e.missing !== undefined) continue;
      const label = pick(e.labels);
      if (!label) continue;
      list.push({ id, label, description: pick(e.descriptions) });
    }
    const count = new Map();
    for (const t of list) count.set(t.label, (count.get(t.label) || 0) + 1);
    return list.map((t) => (count.get(t.label) > 1 ? Object.assign({}, t, { label: t.label + "(" + t.id + ")" }) : t));
  }

  /**
   * @typedef {Object} Candidate
   * @property {string} id
   * @property {string} name
   * @property {string} description
   * @property {number|null} birthYear
   * @property {string[]} positions
   * @property {string[]} countries
   * @property {string|null} imageFile  Commonsのファイル名
   * @property {string|null} jawiki     日本語版Wikipediaの記事名
   * @property {string|null} enwiki     英語版Wikipediaの記事名
   */

  /**
   * 候補の詳細(SPARQL)を、選手ごとにまとめる。
   * SPARQLはポジションや国籍が複数あると行が増えるので、ここで重複をまとめる。
   * @param {Object} resp
   * @param {string[]} [order] この順番で並べる(検索の関連度順)
   * @returns {Candidate[]}
   */
  function parseCandidates(resp, order) {
    /** @type {Map<string, Candidate>} */
    const map = new Map();
    for (const b of bindingsOf(resp)) {
      const id = entityId(val(b, "p"));
      if (!id) continue;
      let c = map.get(id);
      if (!c) {
        const image = val(b, "image");
        c = {
          id,
          name: val(b, "pLabel") || id,
          description: val(b, "pDescription") || "",
          birthYear: yearOf(val(b, "birth")),
          positions: [],
          countries: [],
          imageFile: image ? decodeURIComponent(image.split("/Special:FilePath/")[1] || "") || null : null,
          jawiki: val(b, "jawiki"),
          enwiki: val(b, "enwiki"),
        };
        map.set(id, c);
      }
      const pos = val(b, "posLabel");
      if (pos && !/^Q\d+$/.test(pos) && !c.positions.includes(pos)) c.positions.push(pos);
      const country = val(b, "countryLabel");
      if (country && !/^Q\d+$/.test(country) && !c.countries.includes(country)) c.countries.push(country);
    }
    const list = Array.from(map.values());
    if (order && order.length) {
      list.sort((a, b) => indexOrEnd(order, a.id) - indexOrEnd(order, b.id));
    }
    return list;
  }

  /**
   * 候補を若い順(生年の新しい順)に並べる。生年が分からない選手は最後。
   * 生年が同じなら元の順(検索の関連度の順)を保つ。元の配列は変えない。
   * @param {Candidate[]} list
   * @returns {Candidate[]}
   */
  function sortCandidatesByBirth(list) {
    return (Array.isArray(list) ? list : [])
      .map((c, i) => ({ c, i }))
      .sort((a, b) => {
        const ya = typeof a.c.birthYear === "number" ? a.c.birthYear : null;
        const yb = typeof b.c.birthYear === "number" ? b.c.birthYear : null;
        if (ya !== yb) {
          if (ya == null) return 1;
          if (yb == null) return -1;
          return yb - ya;
        }
        return a.i - b.i;
      })
      .map((x) => x.c);
  }

  function indexOrEnd(arr, v) {
    const i = arr.indexOf(v);
    return i < 0 ? arr.length : i;
  }

  /**
   * @typedef {Object} WikidataStint
   * @property {string} team
   * @property {string} teamId
   * @property {string|null} teamJa   チームの日本語版Wikipediaの記事名
   * @property {string|null} teamEn   チームの英語版Wikipediaの記事名
   * @property {number|null} startYear
   * @property {number|null} endYear
   * @property {string|null} startDate
   * @property {string[]} numbers
   * @property {boolean} isNational
   * @property {boolean} isLoan
   */

  /**
   * 所属チーム(P54)のSPARQL結果を、所属1件ごとにまとめる。
   * @returns {WikidataStint[]}
   */
  function parseWikidataCareer(resp) {
    /** @type {Map<string, WikidataStint>} */
    const map = new Map();
    for (const b of bindingsOf(resp)) {
      const key = val(b, "stmt") || val(b, "team");
      let s = map.get(key);
      if (!s) {
        const teamId = entityId(val(b, "team"));
        s = {
          team: val(b, "teamLabel") || teamId,
          teamId,
          teamJa: val(b, "teamJa"),
          teamEn: val(b, "teamEn"),
          startYear: yearOf(val(b, "start")),
          endYear: yearOf(val(b, "end")),
          startDate: val(b, "start"),
          numbers: [],
          isNational: val(b, "isNational") === "true",
          isLoan: false,
        };
        map.set(key, s);
      }
      const num = normalizeNumber(val(b, "number"));
      if (num && !s.numbers.includes(num)) s.numbers.push(num);
      const acq = val(b, "acqLabel") || "";
      if (/レンタル|期限付き|ローン|loan/i.test(acq)) s.isLoan = true;
    }
    return Array.from(map.values()).sort(byStart);
  }

  function byStart(a, b) {
    const ay = a.startYear == null ? Infinity : a.startYear;
    const by = b.startYear == null ? Infinity : b.startYear;
    if (ay !== by) return ay - by;
    return String(a.startDate || "").localeCompare(String(b.startDate || ""));
  }

  /** 背番号として読める文字列だけを返す("02" はそのまま残す) */
  function normalizeNumber(text) {
    const t = String(text == null ? "" : text).replace(/\s+/g, "");
    return /^\d{1,3}$/.test(t) ? t : null;
  }

  /** "2007-08" → {start:2007, end:2008}、"2010" → {start:2010, end:2010} */
  function parseSeason(text) {
    const t = String(text || "").trim();
    const m = /^(\d{4})(?:\s*[-–/]\s*(\d{2,4}))?/.exec(t);
    if (!m) return null;
    const start = Number(m[1]);
    let end = start;
    if (m[2]) {
      end = m[2].length === 4 ? Number(m[2]) : Math.floor(start / 100) * 100 + Number(m[2]);
      if (end < start) end += 100;
    }
    return { start, end };
  }

  /**
   * 表(table要素)を、rowspan・colspanを展開した2次元の配列にする。
   * @param {HTMLTableElement} table
   * @returns {Array<Array<HTMLTableCellElement>>}
   */
  function expandTable(table) {
    /** @type {Array<Array<HTMLTableCellElement>>} */
    const grid = [];
    const rows = Array.from(table.rows);
    rows.forEach((tr, r) => {
      grid[r] = grid[r] || [];
      let c = 0;
      for (const cell of Array.from(tr.cells)) {
        while (grid[r][c]) c++;
        const rs = Math.max(1, Math.min(200, parseInt(cell.getAttribute("rowspan") || "1", 10) || 1));
        const cs = Math.max(1, Math.min(50, parseInt(cell.getAttribute("colspan") || "1", 10) || 1));
        for (let i = 0; i < rs && r + i < rows.length; i++) {
          grid[r + i] = grid[r + i] || [];
          for (let j = 0; j < cs; j++) grid[r + i][c + j] = cell;
        }
        c += cs;
      }
    });
    return grid;
  }

  /** 脚注([1] など)を除いたセルの文字 */
  function cellText(cell) {
    if (!cell) return "";
    const clone = cell.cloneNode(true);
    clone.querySelectorAll("sup, .reference, style").forEach((n) => n.remove());
    return (clone.textContent || "").replace(/\s+/g, " ").trim();
  }

  /** クラブのセルから正式名(リンクのtitle)を取り出す。なければ表示文字 */
  function clubName(cell) {
    const links = Array.from(cell.querySelectorAll("a[title]"));
    for (const a of links) {
      const title = a.getAttribute("title") || "";
      if (!title || /^en:/i.test(title) || /のページは存在しません/.test(title)) continue;
      if (a.closest("sup")) continue;
      if (/^ファイル:|^File:/.test(title)) continue;
      return title.replace(/\s*\((サッカー|サッカークラブ)\)$/, "");
    }
    return cellText(cell);
  }

  /**
   * @typedef {Object} SeasonRow
   * @property {string} season     表に書かれた年度("2007-08" など)
   * @property {number} startYear
   * @property {number} endYear
   * @property {string} club
   * @property {string|null} number
   * @property {"domestic"|"international"} scope
   */

  /**
   * 日本語版Wikipediaの成績セクションのHTMLから、年度・クラブ・背番号を取り出す。
   * 「背番号」の列がある表だけを使う。
   * @param {string} html
   * @returns {SeasonRow[]}
   */
  function parseWikipediaStats(html) {
    if (!html) return [];
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    /** @type {SeasonRow[]} */
    const out = [];
    for (const table of Array.from(doc.querySelectorAll("table"))) {
      const grid = expandTable(table);
      // 最初に td が現れる行までを見出し行とする
      const firstBody = grid.findIndex((row) => row.some((cell) => cell && cell.tagName === "TD"));
      if (firstBody <= 0) continue;
      const width = Math.max(...grid.map((row) => row.length));
      /** @type {string[][]} 列ごとの見出しの文字 */
      const heads = [];
      for (let c = 0; c < width; c++) {
        heads[c] = [];
        for (let r = 0; r < firstBody; r++) {
          const t = cellText(grid[r][c]);
          if (t && !heads[c].includes(t)) heads[c].push(t);
        }
      }
      const findCol = (names) => heads.findIndex((h) => h.some((t) => names.includes(t)));
      const numCol = findCol(["背番号"]);
      const clubCol = findCol(["クラブ", "チーム", "所属クラブ", "所属"]);
      const seasonCol = findCol(["年度", "シーズン", "年"]);
      if (numCol < 0 || clubCol < 0 || seasonCol < 0) continue;

      // 表の題(最初の見出し行)が「国際大会個人成績」なら国際大会の表。
      // 列の見出しに「国際大会」があるだけの表(国内と国際をまとめた表)は国内扱い
      const titleRow = grid[0].map((cell) => cellText(cell)).join(" ");
      const scope = /国際大会(個人)?成績/.test(titleRow) && !/国内/.test(titleRow) ? "international" : "domestic";

      for (let r = firstBody; r < grid.length; r++) {
        const row = grid[r];
        const seasonCell = row[seasonCol];
        if (!seasonCell || seasonCell.tagName !== "TD") continue;
        const season = cellText(seasonCell);
        const years = parseSeason(season);
        if (!years) continue;
        const club = row[clubCol] ? clubName(row[clubCol]) : "";
        if (!club || /通算/.test(club)) continue;
        out.push({
          season: season.replace(/\s+/g, "").replace(/[–—]/g, "-"),
          startYear: years.start,
          endYear: years.end,
          club,
          number: normalizeNumber(cellText(row[numCol])),
          scope,
        });
      }
    }
    return out;
  }

  /**
   * @typedef {Object} CareerRow
   * @property {string} period
   * @property {number|null} startYear
   * @property {string} team
   * @property {string|null} number  不明なら null
   * @property {boolean} isLoan
   * @property {string} note
   * @property {"wikipedia"|"wikidata"|"wiki"} source  wikipedia=日本語版の成績表 / wiki=他の言語版の記事
   * @property {string|null} [sourceTitle]  記事名(source が wiki のとき)
   * @property {string} [sourceLang]        記事の言語(source が wiki のとき)
   */

  /**
   * 年度ごとの行を、同じクラブ・同じ背番号が続く範囲でまとめる。
   * 国際大会の表は、国内の表にない背番号のときだけ「国際大会のみ」として加える。
   * @param {SeasonRow[]} rows
   * @returns {CareerRow[]}
   */
  function mergeSeasonRows(rows) {
    // 同じ年度・クラブ・背番号・種類の行は1つにする(同じ表が2回読まれても重ならないように)
    const seen = new Set();
    rows = rows.filter((r) => {
      const key = [r.scope, r.season, r.club, r.number].join("\u0000");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const domestic = rows.filter((r) => r.scope === "domestic");
    const intl = rows.filter((r) => r.scope === "international");
    const base = domestic.length ? domestic : intl;

    /** @type {Array<{club:string, number:string|null, first:SeasonRow, last:SeasonRow, note:string, source:string, sourceTitle:string|null, sourceLang?:string}>} */
    const groups = [];
    const push = (r, note) => {
      const prev = groups[groups.length - 1];
      const source = r.source || "wikipedia";
      const sourceTitle = r.sourceTitle || null;
      // 英語版から補った行は記事ごとに出典が違うので、まとめない
      if (prev && prev.club === r.club && prev.number === r.number && prev.note === note && prev.source === source && source === "wikipedia") {
        prev.last = r;
      } else {
        groups.push({ club: r.club, number: r.number, first: r, last: r, note, source, sourceTitle, sourceLang: r.sourceLang });
      }
    };
    base.forEach((r) => push(r, ""));

    if (domestic.length) {
      const known = new Set(domestic.map((r) => r.club + "\u0000" + r.number));
      const extras = intl.filter((r) => r.number && !known.has(r.club + "\u0000" + r.number));
      const extraGroups = [];
      for (const r of extras) {
        const prev = extraGroups[extraGroups.length - 1];
        if (prev && prev.club === r.club && prev.number === r.number) prev.last = r;
        else extraGroups.push({ club: r.club, number: r.number, first: r, last: r, note: "国際大会のみ", source: "wikipedia", sourceTitle: null });
      }
      groups.push(...extraGroups);
    }

    const result = groups.map((g) => ({
      period: g.first.season === g.last.season ? g.first.season : g.first.season + "〜" + g.last.season,
      startYear: g.first.startYear,
      team: g.club,
      number: g.number,
      isLoan: false,
      note: g.note,
      source: g.source,
      sourceTitle: g.sourceTitle,
      sourceLang: g.sourceLang,
    }));
    // 並び順は開始年で(同じ年なら元の順番のまま)
    return result
      .map((r, i) => ({ r, i }))
      .sort((a, b) => a.r.startYear - b.r.startYear || a.i - b.i)
      .map((x) => x.r);
  }

  /** Wikidataの所属期間を "2014–2017" の形にする */
  function formatYears(start, end) {
    if (start == null && end == null) return "期間不明";
    if (start == null) return "〜" + end;
    if (end == null) return start + "〜";
    if (start === end) return String(start);
    return start + "〜" + end;
  }

  /** @param {WikidataStint} s @returns {CareerRow} */
  function stintToRow(s) {
    return {
      period: formatYears(s.startYear, s.endYear),
      startYear: s.startYear,
      team: s.team,
      number: s.numbers.length ? s.numbers.join(" / ") : null,
      isLoan: s.isLoan,
      note: "",
      source: "wikidata",
      sourceTitle: null,
    };
  }

  // ---------- 英語版ウィキペディア ----------
  // クラブのシーズン記事(例: "2005–06 FC Barcelona season")と
  // 大会のメンバー記事(例: "2010 FIFA World Cup squads")から背番号を読む。

  /** 比較用に、記事名の大文字小文字・記号・空白の違いをなくす */
  function normTitle(t) {
    return String(t || "")
      .replace(/\s*\([^)]*\)\s*$/, "")
      .toLowerCase()
      .replace(/[_.\s'’-]+/g, "");
  }

  /**
   * シーズン記事の題名を読む。"2005–06 FC Barcelona season" → {season:"2005-06", club:"FC Barcelona", ...}
   * @returns {{season:string, startYear:number, endYear:number, club:string}|null}
   */
  function parseSeasonTitle(title) {
    const m = /^(\d{4}(?:\s*[–-]\s*\d{2,4})?)\s+(.+?)\s+season$/i.exec(String(title || "").trim());
    if (!m) return null;
    const years = parseSeason(m[1].replace(/–/g, "-"));
    if (!years) return null;
    return { season: m[1].replace(/\s*[–-]\s*/, "-"), startYear: years.start, endYear: years.end, club: m[2] };
  }

  /** 正規表現の特殊文字を無効にする */
  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  /** wikitext の中で、その選手の記事へのリンク [[Title]] / [[Title|表示]] を見つける正規表現 */
  function playerLinkRegExp(title) {
    const t = String(title).trim();
    const first = t.charAt(0);
    const rest = escapeRegExp(t.slice(1)).replace(/[ _]+/g, "[ _]+");
    const head = first.toUpperCase() !== first.toLowerCase() ? "[" + first.toUpperCase() + first.toLowerCase() + "]" : escapeRegExp(first);
    return new RegExp("\\[\\[\\s*" + head + rest + "\\s*(?:\\||\\]\\])");
  }

  /**
   * 記事の wikitext から、その選手の背番号を読む。
   * 1. 選手一覧のテンプレート {{... player|no=10|...name=[[選手]]...}} を優先する
   *    (例: football squad player / Fs player / nat fs g player / fb si player)
   * 2. なければ、見出しに「No.」がある表の行で、最初のセルが数字のもの
   * @param {string} wikitext
   * @param {string} playerTitle 英語版での選手の記事名
   * @returns {string[]} 見つかった背番号(重複なし)
   */
  function parseWikitextNumbers(wikitext, playerTitle) {
    if (!wikitext || !playerTitle) return [];
    const link = playerLinkRegExp(playerTitle);
    const fullName = normName(playerTitle);
    const lines = String(wikitext).split("\n");
    /** @type {string[]} */
    const fromTemplates = [];
    /** @type {Map<string, number>} */
    const fromTables = new Map();
    lines.forEach((line, i) => {
      const hasLink = link.test(line);
      // 1. 選手一覧のテンプレート。選手を含むテンプレートの中に番号の引数があるもの
      //    例: {{Fs player|no=10|name=[[選手]]}} {{Calciatore in rosa|n=30|nome=[[選手]]}}
      //        {{Feff joueur |num=30 |prénom=名|nom=姓}}(フランス語版はリンクではなく名前で書く)
      if (hasLink || /pr[ée]nom\s*=/i.test(line)) {
        for (const tpl of line.match(TEMPLATE_RE) || []) {
          const mentions = link.test(tpl) || frenchNameOf(tpl) === fullName;
          if (!mentions) continue;
          const m = NUMBER_PARAM_RE.exec(tpl);
          if (m) {
            if (!fromTemplates.includes(m[1])) fromTemplates.push(m[1]);
            return;
          }
        }
      }
      if (!hasLink || !/^\|(?![-}+])/.test(line)) return;
      // 2. 表の行。見出しが背番号の列のセルを使う
      const col = tableNumberColumn(lines, i);
      if (col < 0) return;
      if (inTransferSection(lines, i)) return; // 移籍(加入・退団)の表は、そのシーズンに在籍していたとは限らない
      let cells;
      if (/\|\|/.test(line)) {
        // 1行に並べる形 "|25||MF||[[選手]]||..."
        cells = line.slice(1).split("||");
      } else {
        // 1セル1行の形 "|-" / "| 10" / "| [[選手]]"
        let j = i - 1;
        while (j >= 0 && j > i - 25 && !/^\|-/.test(lines[j]) && !/^\{\|/.test(lines[j])) j--;
        if (j < 0 || !/^\|-/.test(lines[j]) || j + 1 > i) return;
        cells = [];
        for (let k = j + 1; k <= i; k++) if (/^\|(?![-}+])/.test(lines[k])) cells.push(lines[k].slice(1));
      }
      const cell = cells[col] == null ? "" : stripCell(cells[col]);
      if (!/^\d{1,3}$/.test(cell)) return;
      fromTables.set(cell, (fromTables.get(cell) || 0) + 1);
    });
    if (fromTemplates.length) return fromTemplates;
    if (!fromTables.size) return [];
    // 表は出場記録などで複数回出ることがあるので、いちばん多い番号を使う
    const best = Array.from(fromTables.entries()).sort((a, b) => b[1] - a[1])[0];
    return [best[0]];
  }

  /** 1行の中のテンプレート {{...}}(中に1段のテンプレートを含んでもよい) */
  const TEMPLATE_RE = /\{\{(?:[^{}]|\{\{[^{}]*\}\})*\}\}/g;
  /** 背番号の引数。言語・テンプレートによって名前が違う */
  const NUMBER_PARAM_RE = /\|\s*(?:no|n|nr|num|number|numero|número|numéro|nummer|dorsal|номер)\s*=\s*(\d{1,3})\s*(?=[|}])/i;

  /** 名前の比較用(大文字小文字・空白・アクセントの違いをなくす) */
  function normName(s) {
    return String(s || "")
      .replace(/\s*\([^)]*\)\s*$/, "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[_\s]+/g, " ")
      .trim();
  }

  /** フランス語版のテンプレートの prénom= と nom= から「名 姓」を作る */
  function frenchNameOf(tpl) {
    const first = /\|\s*pr[ée]nom\s*=\s*([^|}]*)/i.exec(tpl);
    const last = /\|\s*nom\s*=\s*([^|}]*)/i.exec(tpl);
    if (!first || !last) return null;
    return normName(first[1].replace(/\[\[|\]\]/g, "") + " " + last[1].replace(/\[\[|\]\]/g, ""));
  }

  /** セルの書式(align=... | や太字、末尾の点)を除いた中身 */
  function stripCell(cell) {
    let c = String(cell);
    const bar = c.indexOf("|");
    if (bar >= 0 && /=/.test(c.slice(0, bar))) c = c.slice(bar + 1);
    return c.replace(/'''?/g, "").replace(/\.$/, "").trim();
  }

  /** 背番号の列の見出し(各言語)。"#" は行番号のこともあるので、ほかに候補がないときだけ使う */
  const NUMBER_HEADER_RE = /^(No|Nr|Rugnr|Number|Squad no|N[º°o]|N\.º|Núm|Número|Numéro|Numero|Num|Dorsal|Nummer|№|Номер)\.?$/i;

  /**
   * i 行目を含む表の、背番号の列の位置(0から)。見つからなければ -1。
   * 表の始まり "{|" から最初のデータ行までの見出し("!a!!b" や 1行1つの "!a")を見る。
   */
  function tableNumberColumn(lines, i) {
    let start = -1;
    for (let j = i - 1; j >= 0 && j > i - 800; j--) {
      // 先に表の終わり "|}" が来たら、この行は表の中ではない(試合結果のテンプレートの "|goals1 = ..." など)
      if (/^\|\}/.test(lines[j])) return -1;
      if (/^\{\|/.test(lines[j])) {
        start = j;
        break;
      }
    }
    if (start < 0) return -1;
    /** @type {string[]} */
    const heads = [];
    for (let j = start + 1; j < i; j++) {
      const l = lines[j];
      if (/^\|(?![-}+])/.test(l)) break; // 最初のデータ行
      if (!/^!/.test(l)) continue;
      for (const raw of l.slice(1).split("!!")) heads.push(headerText(raw));
    }
    const idx = heads.findIndex((h) => NUMBER_HEADER_RE.test(h));
    if (idx >= 0) return idx;
    return heads.findIndex((h) => h === "#");
  }

  /** 見出しセルの文字(書式・リンクを除く) */
  function headerText(raw) {
    let c = String(raw);
    const bar = c.indexOf("|");
    if (bar >= 0 && /=/.test(c.slice(0, bar))) c = c.slice(bar + 1);
    return c
      .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1")
      .replace(/\[\[|\]\]|'''?|<[^>]*>/g, "")
      .trim();
  }

  /** 移籍(加入・退団・レンタル移籍)の見出しの下か。各言語の語で判定する */
  const TRANSFER_HEADING_RE = /transfer|\bout\b|arrivals|departures|left|ушли|пришли|трансфер|arrivi|partenz|cession|uscit|mercato|salidas|altas|bajas|fichajes|départs|arrivées|transferts|vertrokken|aangetrokken|zugänge|abgänge|saídas|entradas|contrata/i;
  function inTransferSection(lines, i) {
    // 直近の見出しだけでなく、その親の見出し(例: "=== Ушли ===" の下の "==== Лето ====")も見る
    let level = Infinity;
    for (let j = i - 1; j >= 0 && level > 1; j--) {
      const m = /^(=+)\s*(.+?)\s*\1\s*$/.exec(lines[j]);
      if (!m || m[1].length >= level) continue;
      level = m[1].length;
      if (TRANSFER_HEADING_RE.test(m[2])) return true;
    }
    return false;
  }

  /**
   * 大会のメンバー記事の題名から、年と表示名を作る。
   * 日本語版の記事名(言語間リンク)があればそれを使う。
   * @param {string} title
   * @param {string|null} jaTitle
   */
  function tournamentName(title, jaTitle) {
    const yearMatch = /\b(18|19|20)\d{2}\b/.exec(title);
    const year = yearMatch ? Number(yearMatch[0]) : null;
    let name = jaTitle
      ? jaTitle.replace(/(の)?(参加チーム|出場チーム|各国代表メンバー|メンバー|代表メンバー)$/, "").replace(/・$/, "").trim()
      : "";
    if (!name) name = String(title).replace(/\s*squads$/i, "").replace(/\s*[–-]\s*Men's team$/i, "").trim();
    return { year, name };
  }

  /** クラブの大会(クラブワールドカップなど)のメンバー記事か */
  function isClubTournament(title) {
    return /club world cup|club championship|champions league|libertadores|clubs?\b/i.test(title);
  }

  /**
   * 英語版で背番号を探す必要があるクラブと期間を求める(取得する記事を絞るため)。
   * - 日本語版の成績表があるとき: 背番号がない年度だけ
   * - ないとき: Wikidataのクラブの所属すべて(Wikidataの背番号は長い期間に1つだけのことが多いので、シーズンごとの番号で細かくする)
   * @param {WikidataStint[]} stints
   * @param {SeasonRow[]} seasonRows
   * @param {number} [thisYear]
   * @returns {Need[]}
   */
  function clubSeasonNeeds(stints, seasonRows, thisYear) {
    const now = thisYear || new Date().getFullYear();
    const clubs = stints.filter((s) => !s.isNational && s.teamEn);
    /** @type {Need[]} */
    const needs = [];
    if (seasonRows.some((r) => r.number)) {
      for (const r of seasonRows) {
        if (r.number || r.scope !== "domestic") continue;
        const st = findStintForClub(clubs, r.club);
        if (st) needs.push({ teamEn: /** @type {string} */ (st.teamEn), teamId: st.teamId, from: r.startYear, to: r.startYear });
      }
    } else {
      for (const s of clubs) {
        needs.push({
          teamEn: /** @type {string} */ (s.teamEn),
          teamId: s.teamId,
          from: s.startYear == null ? 1900 : s.startYear,
          to: s.endYear == null ? now : s.endYear,
        });
      }
    }
    return needs;
  }

  /**
   * @typedef {Object} Need  背番号を探すクラブと期間
   * @property {string} teamEn  英語版の記事名
   * @property {string} teamId  WikidataのID
   * @property {number} from
   * @property {number} to
   */

  // ---------- 英語版以外の言語版 ----------
  // Wikidataの「クラブのシーズン」(P5138)から各言語版のシーズン記事を見つける。

  /** 英語版で見つからなかったときに探す言語版の順番 */
  const OTHER_LANGS = ["it", "es", "fr", "de", "pt", "nl", "ru"];

  /** 言語コード → 画面に出す名前 */
  const LANG_NAMES = { ja: "日本語版", en: "英語版", it: "イタリア語版", es: "スペイン語版", fr: "フランス語版", de: "ドイツ語版", pt: "ポルトガル語版", nl: "オランダ語版", ru: "ロシア語版" };

  /**
   * @typedef {Object} SeasonItem  Wikidataのシーズン項目の、ある言語版の記事
   * @property {string} teamId
   * @property {number} startYear
   * @property {string} season
   * @property {string} lang
   * @property {string} title
   */

  /**
   * シーズン項目のSPARQL結果(?team ?enLabel ?lang ?title)を読む
   * @returns {SeasonItem[]}
   */
  function parseSeasonItems(resp) {
    /** @type {SeasonItem[]} */
    const out = [];
    for (const b of bindingsOf(resp)) {
      const teamId = entityId(val(b, "team"));
      const lang = val(b, "lang");
      const title = val(b, "title");
      if (!teamId || !lang || !title) continue;
      // シーズンは英語のラベル("2010–11 FC Barcelona season")から。なければ記事名の最初の年
      const fromLabel = parseSeasonTitle(val(b, "enLabel") || "");
      let season = fromLabel ? fromLabel.season : null;
      let startYear = fromLabel ? fromLabel.startYear : null;
      if (startYear == null) {
        const m = /\b(19|20)\d{2}\b/.exec(title);
        if (!m) continue;
        startYear = Number(m[0]);
        season = String(startYear);
      }
      out.push({ teamId, startYear, season: /** @type {string} */ (season), lang, title });
    }
    return out;
  }

  /** シーズンを表すキー */
  function seasonKey(teamId, startYear) {
    return teamId + ":" + startYear;
  }

  /**
   * 見つかったシーズン(どの言語版でも)のキーの集合
   * @param {Need[]} needs
   * @param {EnClubSeason[]} clubSeasons
   */
  function resolvedSeasonKeys(needs, clubSeasons) {
    const keys = new Set();
    for (const c of clubSeasons) {
      const need = needs.find((n) => normTitle(n.teamEn) === normTitle(c.club));
      if (need) keys.add(seasonKey(need.teamId, c.startYear));
    }
    return keys;
  }

  /**
   * 次に読む他言語版の記事を選ぶ。まだ背番号が見つかっていないシーズンごとに、
   * 選手の記事がある言語版の中から OTHER_LANGS の順で round 番目のものを1つ選ぶ。
   * @param {Need[]} needs
   * @param {SeasonItem[]} items
   * @param {Set<string>} resolved
   * @param {Record<string,string>} playerTitles 言語 → その言語版での選手の記事名
   * @param {number} round 0から
   * @returns {Array<SeasonItem & {teamEn:string}>}
   */
  function pickOtherLanguageTargets(needs, items, resolved, playerTitles, round) {
    /** @type {Map<string, Array<SeasonItem & {teamEn:string}>>} */
    const byKey = new Map();
    for (const it of items) {
      if (!playerTitles[it.lang] || !OTHER_LANGS.includes(it.lang)) continue;
      const need = needs.find((n) => n.teamId === it.teamId && it.startYear >= n.from && it.startYear <= n.to);
      if (!need) continue;
      const key = seasonKey(it.teamId, it.startYear);
      if (resolved.has(key)) continue;
      const list = byKey.get(key) || [];
      list.push(Object.assign({ teamEn: need.teamEn }, it));
      byKey.set(key, list);
    }
    const out = [];
    for (const list of byKey.values()) {
      list.sort((a, b) => OTHER_LANGS.indexOf(a.lang) - OTHER_LANGS.indexOf(b.lang));
      if (list[round]) out.push(list[round]);
    }
    return out.sort((a, b) => a.startYear - b.startYear);
  }

  /**
   * 他言語版のシーズン記事を読む
   * @param {{title:string, content:string}} page
   * @param {string} playerTitle その言語版での選手の記事名
   * @param {SeasonItem & {teamEn:string}} target
   * @returns {EnClubSeason|null}
   */
  function readOtherLanguageSeason(page, playerTitle, target) {
    const numbers = parseWikitextNumbers(page.content, playerTitle);
    if (!numbers.length) return null;
    return { title: page.title, season: target.season, startYear: target.startYear, club: target.teamEn, numbers, lang: target.lang };
  }

  /**
   * 選手の各言語版の記事名(SPARQL ?lang ?title)を {言語: 記事名} にする
   * @returns {Record<string,string>}
   */
  function parseSitelinks(resp) {
    /** @type {Record<string,string>} */
    const out = {};
    for (const b of bindingsOf(resp)) {
      const lang = val(b, "lang");
      const title = val(b, "title");
      if (lang && title && !out[lang]) out[lang] = title;
    }
    return out;
  }

  /** 日本語版の成績表のクラブ名に当たるWikidataの所属を探す */
  function findStintForClub(stints, club) {
    const n = normTitle(club);
    return stints.find((s) => normTitle(s.teamJa) === n || normTitle(s.team) === n) || null;
  }

  /**
   * 検索で見つかった記事名のうち、必要なクラブ・シーズンのものだけを返す
   * @param {string[]} titles
   * @param {Need[]} needs
   */
  function filterSeasonTitles(titles, needs) {
    return titles.filter((t) => {
      const p = parseSeasonTitle(t);
      if (!p) return false;
      const club = normTitle(p.club);
      return needs.some((n) => normTitle(n.teamEn) === club && p.startYear >= n.from && p.startYear <= n.to);
    });
  }

  /**
   * @typedef {Object} EnClubSeason
   * @property {string} title
   * @property {string} season
   * @property {number} startYear
   * @property {string} club       クラブ名(英語版の記事名)
   * @property {string[]} numbers
   * @property {string} [lang]     記事の言語(省略時は "en")
   */

  /**
   * @typedef {Object} EnTournament
   * @property {string} title
   * @property {number|null} year
   * @property {string} name
   * @property {string[]} numbers
   */

  /**
   * 英語版の記事本文(action=query&prop=revisions|langlinks)を {title, content, jaTitle} の配列にする
   * @returns {Array<{title:string, content:string, jaTitle:string|null}>}
   */
  function parseRevisions(resp) {
    const pages = resp && resp.query && Array.isArray(resp.query.pages) ? resp.query.pages : [];
    return pages
      .filter((p) => p && !p.missing && p.revisions && p.revisions[0])
      .map((p) => {
        const rev = p.revisions[0];
        const content = (rev.slots && rev.slots.main && rev.slots.main.content) || rev.content || "";
        const ja = Array.isArray(p.langlinks) ? p.langlinks.find((l) => l.lang === "ja") : null;
        return { title: p.title, content, jaTitle: ja ? ja.title || ja["*"] || null : null };
      });
  }

  /**
   * 英語版の全文検索の結果から記事名を取り出す
   * @returns {string[]}
   */
  function parseSearchTitles(resp) {
    const list = resp && resp.query && Array.isArray(resp.query.search) ? resp.query.search : [];
    return list.map((r) => r.title).filter((t) => typeof t === "string");
  }

  /**
   * 1つのシーズン記事のwikitextを読み、クラブのシーズンとしてまとめる。見つからなければ null。
   * @returns {EnClubSeason|null}
   */
  function readClubSeason(page, playerTitle) {
    const p = parseSeasonTitle(page.title);
    if (!p) return null;
    const numbers = parseWikitextNumbers(page.content, playerTitle);
    return numbers.length ? { title: page.title, season: p.season, startYear: p.startYear, club: p.club, numbers, lang: "en" } : null;
  }

  /** @returns {EnTournament|null} */
  function readTournament(page, playerTitle) {
    const numbers = parseWikitextNumbers(page.content, playerTitle);
    if (!numbers.length) return null;
    const t = tournamentName(page.title, page.jaTitle);
    return { title: page.title, year: t.year, name: t.name, numbers };
  }

  /**
   * 英語版のシーズン記事の背番号を、クラブの所属の行に当てはめる。
   * @param {WikidataStint} stint
   * @param {EnClubSeason[]} clubSeasons
   * @returns {CareerRow[]}  当てはまる記事がなければ空
   */
  function stintRowsFromEn(stint, clubSeasons) {
    if (!stint.teamEn) return [];
    const team = normTitle(stint.teamEn);
    const from = stint.startYear == null ? -Infinity : stint.startYear;
    const to = stint.endYear == null ? Infinity : stint.endYear;
    const seasons = clubSeasons
      .filter((c) => normTitle(c.club) === team && c.startYear >= from && c.startYear <= to)
      .sort((a, b) => a.startYear - b.startYear);
    // 続くシーズンで同じ背番号ならまとめる(出典は最初のシーズンの記事)
    /** @type {CareerRow[]} */
    const rows = [];
    let prevEnd = null;
    for (const c of seasons) {
      const number = c.numbers.join(" / ");
      const prev = rows[rows.length - 1];
      if (prev && prev.number === number && prevEnd != null && c.startYear - prevEnd <= 1) {
        prev.period = prev.period.split("〜")[0] + "〜" + c.season;
      } else {
        rows.push({
          period: c.season,
          startYear: c.startYear,
          team: stint.team,
          number,
          isLoan: stint.isLoan,
          note: "",
          source: "wiki",
          sourceTitle: c.title,
          sourceLang: c.lang || "en",
        });
      }
      prevEnd = c.startYear;
    }
    return rows;
  }

  /**
   * Wikidata・日本語版・英語版の結果を合わせて、画面に出す所属履歴を作る。
   * クラブ: 日本語版の成績表を優先。背番号がない年度・所属は英語版のシーズン記事で補う。
   *         成績表がなければWikidataの所属をもとにする。
   * 代表:   英語版の大会メンバー記事から大会ごとの背番号(所属期間は画面に出さないので、代表の所属があるかだけを返す)。
   * @param {WikidataStint[]} stints
   * @param {SeasonRow[]} seasonRows
   * @param {{clubSeasons?: EnClubSeason[], tournaments?: EnTournament[]}} [en]
   * @returns {{clubs: CareerRow[], tournaments: CareerRow[], hasNational: boolean, clubSource: "wikipedia"|"wikidata"|null}}
   */
  function buildCareer(stints, seasonRows, en) {
    const clubSeasons = (en && en.clubSeasons) || [];
    const tournamentsIn = (en && en.tournaments) || [];
    const clubStints = stints.filter((s) => !s.isNational);
    const hasNational = stints.some((s) => s.isNational);

    let clubs;
    let clubSource;
    if (seasonRows.some((r) => r.number)) {
      // 日本語版の成績表で背番号がない年度を、英語版で補う
      const filled = seasonRows.map((r) => {
        if (r.number || r.scope !== "domestic") return r;
        const st = findStintForClub(clubStints, r.club);
        if (!st || !st.teamEn) return r;
        const team = normTitle(st.teamEn);
        const hit = clubSeasons.find((c) => normTitle(c.club) === team && c.startYear === r.startYear);
        return hit ? Object.assign({}, r, { number: hit.numbers.join(" / "), source: "wiki", sourceTitle: hit.title, sourceLang: hit.lang || "en" }) : r;
      });
      clubs = mergeSeasonRows(filled);
      clubSource = "wikipedia";
    } else {
      clubs = [];
      for (const s of clubStints) {
        const fromEn = stintRowsFromEn(s, clubSeasons);
        if (fromEn.length) clubs.push(...fromEn);
        else clubs.push(stintToRow(s));
      }
      clubs.sort((a, b) => (a.startYear == null ? Infinity : a.startYear) - (b.startYear == null ? Infinity : b.startYear));
      clubSource = clubs.length ? "wikidata" : null;
    }

    const tournaments = tournamentsIn
      .slice()
      .sort((a, b) => (a.year == null ? Infinity : a.year) - (b.year == null ? Infinity : b.year))
      .map((t) => ({
        period: t.year ? String(t.year) : "年不明",
        startYear: t.year,
        team: t.name,
        number: t.numbers.join(" / "),
        isLoan: false,
        note: "",
        source: /** @type {"wiki"} */ ("wiki"),
        sourceTitle: t.title,
        sourceLang: "en",
      }));

    return { clubs, tournaments, hasNational, clubSource };
  }

  S.parse = {
    OTHER_LANGS,
    LANG_NAMES,
    parseSeasonItems,
    resolvedSeasonKeys,
    pickOtherLanguageTargets,
    readOtherLanguageSeason,
    parseSitelinks,
    parseSeasonTitle,
    parseWikitextNumbers,
    tournamentName,
    isClubTournament,
    clubSeasonNeeds,
    filterSeasonTitles,
    parseRevisions,
    parseSearchTitles,
    readClubSeason,
    readTournament,
    entityId,
    yearOf,
    normalizeNumber,
    parseSeason,
    parseSearchIds,
    playerSearchQuery,
    teamSearchQueries,
    mergeIds,
    parseTeamOptions,
    parseCandidates,
    sortCandidatesByBirth,
    parseWikidataCareer,
    parseWikipediaStats,
    mergeSeasonRows,
    formatYears,
    buildCareer,
  };
})();
