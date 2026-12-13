"use strict";
/*
 * Wikidata・Wikipedia・Wikimedia Commons との通信。
 * どれも無料で、ブラウザから直接呼べる(CORS対応)。
 */
(function () {
  const S = (window.Sebango = window.Sebango || {});

  const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
  const SPARQL = "https://query.wikidata.org/sparql";
  const JAWIKI_API = "https://ja.wikipedia.org/w/api.php";
  const ENWIKI_API = "https://en.wikipedia.org/w/api.php";
  const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
  const TIMEOUT_MS = 20000;
  // SPARQLはときどき十数秒かかることがある(サーバー側の上限は60秒)ので長めに待つ
  const SPARQL_TIMEOUT_MS = 50000;

  // Wikimediaのルール: ブラウザでは User-Agent の代わりに Api-User-Agent を付ける。
  const API_USER_AGENT = "sebango-search/0.1 (static web app; https://github.com/ishikawa530806-commits/sebango-search)";

  /** 通信の失敗を表すエラー */
  class FetchError extends Error {
    /** @param {"network"|"http"|"timeout"} kind @param {string} message */
    constructor(kind, message) {
      super(message);
      this.kind = kind;
    }
  }

  /**
   * @param {string} url
   * @param {Record<string,string>} params
   */
  function withParams(url, params) {
    const u = new URL(url);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return u.toString();
  }

  /**
   * JSONを取得する。タイムアウトとエラーの種類分けをする。
   * @param {string} url
   * @param {Record<string,string>} [headers]
   * @param {number} [timeoutMs]
   */
  async function getJson(url, headers, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || TIMEOUT_MS);
    let res;
    try {
      res = await fetch(url, {
        headers: Object.assign({ "Api-User-Agent": API_USER_AGENT }, headers || {}),
        signal: ctrl.signal,
      });
    } catch (e) {
      if (e && e.name === "AbortError") throw new FetchError("timeout", "応答がありませんでした");
      throw new FetchError("network", "通信できませんでした");
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new FetchError("http", "サーバーがエラーを返しました(" + res.status + ")");
    try {
      return await res.json();
    } catch (e) {
      throw new FetchError("http", "想定外の形式のデータが返りました");
    }
  }

  /** SPARQLを実行する */
  function sparql(query) {
    // 空白をまとめて短くする(同じ問い合わせがサーバー側のキャッシュに当たりやすくなる)
    const compact = query.replace(/\s+/g, " ").trim();
    return getJson(
      withParams(SPARQL, { query: compact, format: "json" }),
      { Accept: "application/sparql-results+json" },
      SPARQL_TIMEOUT_MS
    );
  }

  /** Q123 の形だけを通す(SPARQLに埋め込むため) */
  function safeIds(ids) {
    return ids.filter((id) => /^Q\d+$/.test(id));
  }

  /**
   * サッカー選手を検索し、IDを関連度順に返す。
   * Wikidataの全文検索で、職業が「サッカー選手」のものに絞り込む。
   * 国籍のIDを渡すと国籍(P27)がそのどれかの選手、チームのIDを渡すと所属(P54)にそのチームがある選手だけにする。
   * 名前は、チームを渡したときは空でもよい。
   * @param {string} name
   * @param {string[]} [countryIds]
   * @param {string|null} [teamId]
   * @returns {Promise<string[]>}
   */
  async function searchPlayerIds(name, countryIds, teamId) {
    const resp = await getJson(
      withParams(WIKIDATA_API, {
        action: "query",
        list: "search",
        srsearch: S.parse.playerSearchQuery(name, countryIds, teamId),
        srlimit: "20",
        srprop: "",
        format: "json",
        formatversion: "2",
        origin: "*",
      })
    );
    return S.parse.parseSearchIds(resp);
  }

  /**
   * IDの名前と説明(日本語、なければ英語など)
   * @param {string[]} ids
   */
  function fetchLabels(ids) {
    return getJson(
      withParams(WIKIDATA_API, {
        action: "wbgetentities",
        ids: ids.join("|"),
        props: "labels|descriptions",
        languages: "ja|en",
        languagefallback: "1",
        format: "json",
        origin: "*",
      })
    );
  }

  /**
   * 入力された文字に当たるサッカーのチーム(クラブ・代表)の候補。入力の途中でも当たる。
   * @param {string} text
   * @returns {Promise<Array<{id:string, label:string, description:string}>>}
   */
  async function searchTeams(text) {
    const queries = S.parse.teamSearchQueries(text);
    if (!queries.length) return [];
    // 「* 付き」と「* なし」を同時に探し、* 付きの結果を先にして合わせる(理由は teamSearchQueries)
    const responses = await Promise.all(
      queries.map((query) =>
        getJson(
          withParams(WIKIDATA_API, {
            action: "query",
            list: "search",
            srsearch: query,
            srlimit: "10",
            srprop: "",
            format: "json",
            formatversion: "2",
            origin: "*",
          })
        )
      )
    );
    const ids = S.parse.mergeIds(responses.map(S.parse.parseSearchIds), 10);
    if (!ids.length) return [];
    return S.parse.parseTeamOptions(ids, await fetchLabels(ids));
  }

  /**
   * チームのIDから名前と説明を取る(URLから検索画面を開いたとき、チーム名を表示するため)
   * @param {string} id
   * @returns {Promise<{id:string, label:string, description:string}|null>}
   */
  async function fetchTeam(id) {
    const [safe] = safeIds([id]);
    if (!safe) return null;
    const [team] = S.parse.parseTeamOptions([safe], await fetchLabels([safe]));
    return team || null;
  }

  /**
   * 選手の基本情報(名前・生年・ポジション・国籍・写真・日本語版記事名)
   * @param {string[]} ids
   */
  async function fetchCandidates(ids) {
    const list = safeIds(ids);
    if (!list.length) return [];
    const values = list.map((id) => "wd:" + id).join(" ");
    const query = `
      SELECT ?p ?pLabel ?pDescription ?birth ?posLabel ?countryLabel ?image ?jawiki ?enwiki WHERE {
        VALUES ?p { ${values} }
        OPTIONAL { ?p wdt:P569 ?birth }
        OPTIONAL { ?p wdt:P413 ?pos }
        OPTIONAL { ?p wdt:P27 ?country }
        OPTIONAL { ?p wdt:P18 ?image }
        OPTIONAL { ?art schema:about ?p ; schema:isPartOf <https://ja.wikipedia.org/> ; schema:name ?jawiki }
        OPTIONAL { ?enart schema:about ?p ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enwiki }
        SERVICE wikibase:label { bd:serviceParam wikibase:language "ja,en". }
      }`;
    return S.parse.parseCandidates(await sparql(query), list);
  }

  /**
   * 所属チームの履歴(P54)。背番号(P1618)・期間(P580/P582)・移籍の種類(P1642)つき。
   * @param {string} id
   */
  async function fetchWikidataCareer(id) {
    const [safe] = safeIds([id]);
    if (!safe) return [];
    const query = `
      SELECT ?stmt ?team ?teamLabel ?teamJa ?teamEn ?start ?end ?number ?acqLabel ?isNational WHERE {
        wd:${safe} p:P54 ?stmt .
        ?stmt ps:P54 ?team .
        OPTIONAL { ?tja schema:about ?team ; schema:isPartOf <https://ja.wikipedia.org/> ; schema:name ?teamJa }
        OPTIONAL { ?ten schema:about ?team ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?teamEn }
        OPTIONAL { ?stmt pq:P580 ?start }
        OPTIONAL { ?stmt pq:P582 ?end }
        OPTIONAL { ?stmt pq:P1618 ?number }
        OPTIONAL { ?stmt pq:P1642 ?acq }
        BIND(EXISTS { ?team wdt:P31/wdt:P279* wd:Q6979593 } AS ?isNational)
        SERVICE wikibase:label { bd:serviceParam wikibase:language "ja,en". }
      }`;
    return S.parse.parseWikidataCareer(await sparql(query));
  }

  /**
   * 日本語版Wikipediaの記事から「成績」の見出しの部分を取り出し、年度ごとの背番号を返す。
   * 記事がない・表がない場合は空の配列。
   * @param {string|null} title
   */
  async function fetchWikipediaSeasons(title) {
    if (!title) return [];
    const base = { action: "parse", page: title, redirects: "1", format: "json", formatversion: "2", origin: "*" };
    const secResp = await getJson(withParams(JAWIKI_API, Object.assign({ prop: "sections" }, base)));
    const sections = secResp && secResp.parse && Array.isArray(secResp.parse.sections) ? secResp.parse.sections : [];
    const matched = sections.filter((s) => /成績/.test(s.line || "") && !/監督|指導|コーチ/.test(s.line || ""));
    // 親の見出しを取得すると子の見出しの中身も含まれるので、子は除く(同じ表を2回読まないため)
    const targets = matched
      .filter((s) => !matched.some((p) => p !== s && String(s.number || "").startsWith(String(p.number || "") + ".")))
      .slice(0, 3);
    const rows = [];
    for (const sec of targets) {
      const resp = await getJson(
        withParams(
          JAWIKI_API,
          Object.assign({ prop: "text", section: String(sec.index), disablelimitreport: "1", disableeditsection: "1" }, base)
        )
      );
      const html = resp && resp.parse ? resp.parse.text : "";
      rows.push(...S.parse.parseWikipediaStats(html));
    }
    return rows;
  }

  /**
   * 英語版ウィキペディアで、選手の記事にリンクしている記事を探す
   * @param {string} playerTitle
   * @param {string} intitle 題名に含む語("season" / "squads")
   * @param {number} limit
   */
  async function searchEnLinking(playerTitle, intitle, limit) {
    const resp = await getJson(
      withParams(ENWIKI_API, {
        action: "query",
        list: "search",
        srsearch: 'linksto:"' + playerTitle.replace(/"/g, "") + '" intitle:' + intitle,
        srnamespace: "0",
        srlimit: String(limit),
        srprop: "",
        format: "json",
        formatversion: "2",
        origin: "*",
      })
    );
    return S.parse.parseSearchTitles(resp);
  }

  /** 英語版の記事本文と日本語版の記事名を取得する */
  function fetchEnPages(titles) {
    return fetchWikiPages("en", titles);
  }

  /**
   * ある言語版の記事本文と日本語版の記事名をまとめて取得する(5件ずつ、同時に3つまで)
   * @param {string} lang
   * @param {string[]} titles
   */
  async function fetchWikiPages(lang, titles) {
    if (!/^[a-z]{2,3}$/.test(lang)) return [];
    const api = "https://" + lang + ".wikipedia.org/w/api.php";
    const batches = [];
    for (let i = 0; i < titles.length; i += 5) batches.push(titles.slice(i, i + 5));
    const pages = [];
    for (let i = 0; i < batches.length; i += 3) {
      const results = await Promise.all(
        batches.slice(i, i + 3).map((batch) =>
          getJson(
            withParams(api, {
              action: "query",
              prop: "revisions|langlinks",
              rvprop: "content",
              rvslots: "main",
              lllang: "ja",
              lllimit: "max",
              titles: batch.join("|"),
              format: "json",
              formatversion: "2",
              origin: "*",
            }),
            undefined,
            30000
          )
        )
      );
      for (const r of results) pages.push(...S.parse.parseRevisions(r));
    }
    return pages;
  }

  /**
   * 英語版ウィキペディアから背番号を探す。
   * - クラブ: 必要なクラブ・シーズンの「シーズン記事」だけを読む
   * - 代表: 「大会のメンバー記事」(squads)を読む
   * @param {string|null} playerTitle 英語版での選手の記事名
   * @param {Array<{teamEn:string, from:number, to:number}>} needs
   */
  async function fetchEnglishNumbers(playerTitle, needs) {
    const empty = { clubSeasons: [], tournaments: [] };
    if (!playerTitle) return empty;
    const [seasonTitles, squadTitles] = await Promise.all([
      needs.length ? searchEnLinking(playerTitle, "season", 500) : Promise.resolve([]),
      searchEnLinking(playerTitle, "squads", 50),
    ]);
    const wantedSeasons = S.parse.filterSeasonTitles(seasonTitles, needs).slice(0, 40);
    const wantedSquads = squadTitles.filter((t) => /squads$/i.test(t) && !S.parse.isClubTournament(t)).slice(0, 30);
    const [seasonPages, squadPages] = await Promise.all([fetchEnPages(wantedSeasons), fetchEnPages(wantedSquads)]);
    return {
      clubSeasons: seasonPages.map((p) => S.parse.readClubSeason(p, playerTitle)).filter(Boolean),
      tournaments: squadPages.map((p) => S.parse.readTournament(p, playerTitle)).filter(Boolean),
    };
  }

  /** 調べる言語版(SPARQLに埋め込むので固定の一覧から作る) */
  const LANG_FILTER = S.parse.OTHER_LANGS.map((l) => '"' + l + '"').join(",");

  /**
   * 選手の各言語版の記事名 {言語: 記事名}
   * @param {string} id
   */
  async function fetchPlayerSitelinks(id) {
    const [safe] = safeIds([id]);
    if (!safe) return {};
    const query = `
      SELECT ?lang ?title WHERE {
        ?art schema:about wd:${safe} ; schema:inLanguage ?lang ; schema:name ?title ; schema:isPartOf ?site .
        FILTER(CONTAINS(STR(?site), ".wikipedia.org/"))
        FILTER(?lang IN (${LANG_FILTER}))
      }`;
    return S.parse.parseSitelinks(await sparql(query));
  }

  /**
   * クラブのシーズン項目(P5138 = そのクラブ)と、その各言語版の記事名
   * @param {string[]} teamIds
   */
  async function fetchSeasonItems(teamIds) {
    const ids = safeIds(Array.from(new Set(teamIds)));
    if (!ids.length) return [];
    const query = `
      SELECT ?team ?enLabel ?lang ?title WHERE {
        VALUES ?team { ${ids.map((i) => "wd:" + i).join(" ")} }
        ?season wdt:P5138 ?team .
        OPTIONAL { ?season rdfs:label ?enLabel FILTER(LANG(?enLabel) = "en") }
        ?art schema:about ?season ; schema:inLanguage ?lang ; schema:name ?title ; schema:isPartOf ?site .
        FILTER(CONTAINS(STR(?site), ".wikipedia.org/"))
        FILTER(?lang IN (${LANG_FILTER}))
      }`;
    return S.parse.parseSeasonItems(await sparql(query));
  }

  /**
   * 英語版で見つからなかったシーズンを、他の言語版(イタリア語・スペイン語・フランス語など)で探す。
   * シーズンごとに1つの言語版を読み、見つからなければ次の言語版へ(最大3回)。
   * @param {string} playerId
   * @param {Array<{teamEn:string, teamId:string, from:number, to:number}>} needs
   * @param {Array<any>} found 英語版で見つかったシーズン
   */
  async function fetchOtherLanguageNumbers(playerId, needs, found) {
    if (!needs.length) return [];
    const [titles, items] = await Promise.all([fetchPlayerSitelinks(playerId), fetchSeasonItems(needs.map((n) => n.teamId))]);
    if (!Object.keys(titles).length || !items.length) return [];
    const resolved = S.parse.resolvedSeasonKeys(needs, found);
    const results = [];
    for (let round = 0; round < 3; round++) {
      const targets = S.parse.pickOtherLanguageTargets(needs, items, resolved, titles, round).slice(0, 30);
      if (!targets.length) break;
      // 言語ごとにまとめて取得する
      const byLang = new Map();
      for (const t of targets) byLang.set(t.lang, (byLang.get(t.lang) || []).concat([t]));
      const perLang = await Promise.all(
        Array.from(byLang.entries()).map(async ([lang, list]) => {
          const pages = await fetchWikiPages(lang, list.map((t) => t.title)).catch(() => []);
          const out = [];
          for (const t of list) {
            const page = pages.find((p) => p.title === t.title);
            const season = page ? S.parse.readOtherLanguageSeason(page, titles[lang], t) : null;
            if (season) out.push(season);
          }
          return out;
        })
      );
      for (const list of perLang) results.push(...list);
      S.parse.resolvedSeasonKeys(needs, results).forEach((k) => resolved.add(k));
    }
    return results;
  }

  /**
   * Commonsの画像の縮小版URLと、作者・ライセンス(表示に必須)
   * @param {string|null} fileName
   * @returns {Promise<{thumbUrl:string, pageUrl:string, artist:string, license:string}|null>}
   */
  async function fetchImageInfo(fileName) {
    if (!fileName) return null;
    const resp = await getJson(
      withParams(COMMONS_API, {
        action: "query",
        titles: "File:" + fileName,
        prop: "imageinfo",
        iiprop: "url|extmetadata",
        iiurlwidth: "240",
        format: "json",
        formatversion: "2",
        origin: "*",
      })
    );
    const page = resp && resp.query && resp.query.pages && resp.query.pages[0];
    const info = page && page.imageinfo && page.imageinfo[0];
    if (!info || !info.thumburl) return null;
    const meta = info.extmetadata || {};
    const license = htmlToText(meta.LicenseShortName && meta.LicenseShortName.value);
    if (!license) return null; // ライセンスが分からない画像は出さない
    return {
      thumbUrl: info.thumburl,
      pageUrl: info.descriptionurl,
      artist: htmlToText(meta.Artist && meta.Artist.value) || "不明",
      license,
    };
  }

  /** HTMLの文字列から文字だけを取り出す(DOMParserはスクリプトを実行しない) */
  function htmlToText(html) {
    if (!html) return "";
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
  }

  S.api = {
    FetchError,
    searchPlayerIds,
    searchTeams,
    fetchTeam,
    fetchCandidates,
    fetchWikidataCareer,
    fetchWikipediaSeasons,
    fetchEnglishNumbers,
    fetchOtherLanguageNumbers,
    fetchImageInfo,
  };
})();
