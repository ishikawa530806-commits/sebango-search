"use strict";
/*
 * 画面の表示と操作。
 * URLの # の後ろで画面を切り替える(ブラウザの「戻る」が使えるように)。
 *   #/                    検索画面
 *   #/search?q=名前       候補選択画面
 *   #/search?q=名前&c=Q155&t=Q170566  候補選択画面(c: 国籍。js/countries.js の id / t: 所属チームのWikidataのID)
 *                         q は t があれば空でもよい
 *   #/player/Q123         結果画面
 */
(function () {
  const S = (window.Sebango = window.Sebango || {});
  const { api, storage, parse, countries } = S;

  const main = /** @type {HTMLElement} */ (document.getElementById("main"));
  const form = /** @type {HTMLFormElement} */ (document.getElementById("search-form"));
  const input = /** @type {HTMLInputElement} */ (document.getElementById("search-input"));
  const countryInput = /** @type {HTMLInputElement} */ (document.getElementById("country-input"));
  const countryList = /** @type {HTMLDataListElement} */ (document.getElementById("country-list"));
  const teamInput = /** @type {HTMLInputElement} */ (document.getElementById("team-input"));
  const teamList = /** @type {HTMLDataListElement} */ (document.getElementById("team-list"));

  // 国籍の候補。文字を入れると、ブラウザが日本語名・英語名で絞り込んで出す
  for (const c of countries.COUNTRIES) {
    const option = document.createElement("option");
    option.value = c.ja;
    option.label = c.en;
    countryList.append(option);
  }

  /** 画面を切り替えるたびに増やす。古い通信の結果で画面を上書きしないため */
  let renderToken = 0;

  // ---------- 所属チームの候補 ----------
  // 文字を入れると、少し待ってからWikidataでチームを探し、候補(datalist)を差し替える。

  /** これまでに出した候補(表示名 → チーム)。選ばれた表示名からIDを引くため */
  const teamsByLabel = new Map();
  /** 入力した文字ごとの候補(同じ文字で何度も問い合わせないため。ページを開いている間だけ) */
  const teamSuggestCache = new Map();
  let teamSuggestTimer = 0;

  /** @param {{id:string, label:string, description:string}} team */
  function rememberTeam(team) {
    teamsByLabel.set(team.label, team);
  }

  /** 入力された文字に当たるチーム(候補として出したもの)。なければ null */
  function knownTeam(text) {
    return teamsByLabel.get(text.trim()) || null;
  }

  /** 候補を探すほどの文字があるか(英数字だけなら2文字以上) */
  function enoughForSuggest(text) {
    return /^[\x00-\x7f]*$/.test(text) ? text.length >= 2 : text.length >= 1;
  }

  async function suggestTeams(text) {
    let list = teamSuggestCache.get(text);
    if (!list) {
      list = await api.searchTeams(text);
      teamSuggestCache.set(text, list);
    }
    if (teamInput.value.trim() !== text) return; // 待っている間に入力が変わった
    list.forEach(rememberTeam);
    teamList.replaceChildren(
      ...list.map((t) => {
        const option = document.createElement("option");
        option.value = t.label;
        if (t.description) option.label = t.description;
        return option;
      })
    );
  }

  teamInput.addEventListener("input", () => {
    teamInput.setCustomValidity("");
    input.setCustomValidity("");
    clearTimeout(teamSuggestTimer);
    const text = teamInput.value.trim();
    if (!text || knownTeam(text) || !enoughForSuggest(text)) return;
    teamSuggestTimer = setTimeout(() => {
      // 候補が取れなくても検索はできるので、失敗は画面に出さない
      suggestTeams(text).catch(() => {});
    }, 300);
  });

  /**
   * 入力欄のチーム名をチームに決める。候補から選んでいなくても、名前がちょうど一致するチームがあればそれにする。
   * @param {string} text
   * @returns {Promise<{id:string, label:string, description:string}|null>}
   */
  async function resolveTeam(text) {
    const known = knownTeam(text);
    if (known) return known;
    const list = await api.searchTeams(text);
    list.forEach(rememberTeam);
    const key = text.trim().toLowerCase();
    return list.find((t) => t.label.toLowerCase() === key) || null;
  }

  /**
   * IDからチームを取る(URLから開いたとき、入力欄と見出しに名前を出すため)
   * @param {string} id
   */
  async function teamById(id) {
    for (const t of teamsByLabel.values()) if (t.id === id) return t;
    let team = storage.getCache("team:" + id);
    if (!team) {
      team = await api.fetchTeam(id);
      if (team) storage.setCache("team:" + id, team);
    }
    if (team) rememberTeam(team);
    return team;
  }

  // ---------- 要素を組み立てる小さな関数(innerHTMLは使わない) ----------

  /**
   * @param {string} tag
   * @param {Record<string, any>|null} [props]
   * @param {...(Node|string|null|undefined|false|Array<Node|string|null|undefined|false>)} children
   */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    appendAll(el, children);
    return el;
  }

  function appendAll(el, children) {
    for (const c of children) {
      if (c == null || c === false) continue;
      if (Array.isArray(c)) appendAll(el, c);
      else el.append(typeof c === "string" ? document.createTextNode(c) : c);
    }
  }

  /** 外部リンク(新しいタブで開く) */
  function extLink(href, text) {
    return h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
  }

  /** 読み込み中の文言を差し替える */
  function setLoadingText(message) {
    const el = main.querySelector(".status-text");
    if (el) el.textContent = message;
  }

  function show(...nodes) {
    main.replaceChildren(...nodes);
    window.scrollTo(0, 0);
  }

  function loading(message) {
    const slow = h("p", { class: "small muted slow-note", hidden: true }, "Wikidataの応答が遅くなっています。もうしばらくお待ちください(最大1分ほど)。");
    const el = h(
      "div",
      { class: "status-wrap" },
      h("div", { class: "status", role: "status" }, h("span", { class: "spinner", "aria-hidden": "true" }), h("span", { class: "status-text", text: message })),
      slow
    );
    setTimeout(() => {
      if (el.isConnected) slow.hidden = false;
    }, 6000);
    return el;
  }

  /** @param {unknown} err */
  function errorBox(err, retry) {
    const msg =
      err instanceof api.FetchError
        ? err.kind === "timeout"
          ? "Wikidataからの応答がありませんでした。時間をおいてもう一度お試しください。"
          : err.kind === "network"
          ? "インターネットに接続できませんでした。接続を確認してもう一度お試しください。"
          : "データの取得に失敗しました(" + err.message + ")。時間をおいてもう一度お試しください。"
        : "予期しないエラーが起きました。";
    if (!(err instanceof api.FetchError)) console.error(err);
    return h(
      "div",
      { class: "message message-error", role: "alert" },
      h("p", { text: msg }),
      retry ? h("button", { type: "button", class: "btn", onclick: retry }, "もう一度試す") : null
    );
  }

  // ---------- 画面 ----------

  function renderHome() {
    document.title = "背番号ヒストリー";
    input.value = "";
    input.setCustomValidity("");
    countryInput.value = "";
    countryInput.setCustomValidity("");
    teamInput.value = "";
    teamInput.setCustomValidity("");
    const history = storage.getHistory();
    show(
      h(
        "section",
        { class: "hero" },
        h("h2", { text: "選手の背番号の歴史を調べる" }),
        h(
          "p",
          { class: "muted" },
          "選手名を入れると、所属したチームと、そのときの背番号を表示します。日本語でも英語でも検索できます。国籍や所属チームでも絞り込めます(どちらも入れなくてもかまいません)。所属チームを入れたときは、選手名なしでも、そのチームに所属したことがある選手を探せます。"
        ),
        h(
          "div",
          { class: "examples" },
          h("span", { class: "muted small", text: "例:" }),
          ["本田圭佑", "中村俊輔", "Lionel Messi", "三笘薫"].map((name) =>
            h("a", { class: "chip", href: "#/search?q=" + encodeURIComponent(name) }, name)
          )
        )
      ),
      history.length
        ? h(
            "section",
            { class: "card" },
            h(
              "div",
              { class: "card-head" },
              h("h3", { text: "最近見た選手" }),
              h(
                "button",
                {
                  type: "button",
                  class: "btn-link",
                  onclick: () => {
                    storage.clearHistory();
                    renderHome();
                  },
                },
                "履歴を消す"
              )
            ),
            h(
              "div",
              { class: "chips" },
              history.map((item) => h("a", { class: "chip", href: "#/player/" + item.id }, item.name))
            )
          )
        : null,
      h(
        "section",
        { class: "about small muted" },
        h("p", null, "データの取得元: ", extLink("https://www.wikidata.org/", "Wikidata"), "・", extLink("https://ja.wikipedia.org/", "ウィキペディア日本語版"), "(どちらも無料で公開されているデータです)"),
        h("p", { text: "背番号は、ウィキペディア日本語版の成績表、英語版ウィキペディアのシーズン記事・大会メンバー記事、ほかの言語版(イタリア語・スペイン語・フランス語・ドイツ語・ポルトガル語・オランダ語・ロシア語)のシーズン記事、Wikidataの順に探します。どこにも記載がない場合は「不明」と表示します。" })
      )
    );
    input.focus();
  }

  /** 検索画面のURL */
  function searchHash(q, countryId, teamId) {
    return (
      "#/search?q=" +
      encodeURIComponent(q) +
      (countryId ? "&c=" + encodeURIComponent(countryId) : "") +
      (teamId ? "&t=" + encodeURIComponent(teamId) : "")
    );
  }

  /**
   * @param {string} query            選手名(チームがあれば空でもよい)
   * @param {string|null} [countryId] js/countries.js の id。なければ国籍で絞り込まない
   * @param {string|null} [teamIdIn]  所属チームのWikidataのID。なければチームで絞り込まない
   */
  async function renderSearch(query, countryId, teamIdIn) {
    const token = ++renderToken;
    const q = query.trim();
    const country = countries.findCountryById(countryId);
    const teamId = teamIdIn && /^Q\d+$/.test(teamIdIn) ? teamIdIn : null;
    input.value = q;
    input.setCustomValidity("");
    countryInput.value = country ? country.ja : "";
    countryInput.setCustomValidity("");
    teamInput.setCustomValidity("");
    if (!q && !teamId) {
      location.hash = "#/";
      return;
    }
    show(loading("検索しています…"));
    try {
      const cacheKey = "search:" + q + "|" + (country ? country.id : "") + "|" + (teamId || "");
      const cached = storage.getCache(cacheKey);
      // チーム名(表示用)と選手の検索を同時に行う
      const [team, candidates] = await Promise.all([
        teamId ? teamById(teamId).catch(() => null) : Promise.resolve(null),
        cached
          ? Promise.resolve(cached)
          : api.searchPlayerIds(q, country ? country.p27 : [], teamId).then(async (ids) => {
              const list = await api.fetchCandidates(ids);
              storage.setCache(cacheKey, list);
              return list;
            }),
      ]);
      if (token !== renderToken) return;

      const teamName = team ? team.label : teamId;
      teamInput.value = team ? team.label : "";
      const conditions = [country ? "国籍: " + country.ja : null, q && teamId ? "所属チーム: " + teamName : null].filter(Boolean);
      const label = (q ? "「" + q + "」" : "所属チーム「" + teamName + "」の選手") + (conditions.length ? "(" + conditions.join("、") + ")" : "");
      document.title = label + "の検索結果 - 背番号ヒストリー";

      if (candidates.length === 0) {
        show(
          h(
            "div",
            { class: "message" },
            h("p", { text: label + "に当てはまるサッカー選手が見つかりませんでした。" }),
            q ? h("p", { class: "muted small", text: "フルネームや英語の表記(例: Kaoru Mitoma)でも試してみてください。" }) : null,
            country
              ? h("p", { class: "small" }, h("a", { href: searchHash(q, null, teamId) }, "国籍を指定せずに検索する"))
              : null,
            q && teamId
              ? h("p", { class: "small" }, h("a", { href: searchHash(q, country ? country.id : null, null) }, "所属チームを指定せずに検索する"))
              : null
          )
        );
        return;
      }
      // 1人だけでも候補の一覧を出し、選んでもらう
      show(
        h("h2", { class: "page-title", text: label + "の検索結果(" + (candidates.length >= 20 ? "上位20人" : candidates.length + "人") + ")" }),
        h(
          "p",
          {
            class: "muted small",
            text:
              candidates.length < 20
                ? "調べたい選手を選んでください(若い順。生年が分からない選手は最後)。"
                : q
                ? "調べたい選手を選んでください(検索で上位の20人を若い順に表示)。見つからないときは、フルネームで検索するか、国籍・所属チームで絞り込んでください。"
                : "このチームに所属したことがある選手のうち、検索で上位の20人を若い順に表示しています。選手名や国籍を入れると絞り込めます。",
          }
        ),
        // 並べ替えは表示のときに行う(キャッシュは検索の順のまま)
        h("ul", { class: "candidates" }, parse.sortCandidatesByBirth(candidates).map(candidateItem))
      );
    } catch (err) {
      if (token !== renderToken) return;
      show(errorBox(err, () => renderSearch(q, countryId, teamId)));
    }
  }

  /** @param {any} c */
  function candidateItem(c) {
    const facts = [
      c.birthYear ? c.birthYear + "年生" : null,
      c.positions.length ? c.positions.join("・") : null,
      c.countries.length ? c.countries.join("・") : null,
    ].filter(Boolean);
    return h(
      "li",
      null,
      h(
        "a",
        { class: "candidate", href: "#/player/" + c.id },
        h("span", { class: "candidate-name", text: c.name }),
        facts.length ? h("span", { class: "candidate-facts", text: facts.join(" / ") }) : null,
        c.description ? h("span", { class: "candidate-desc muted small", text: c.description }) : null
      )
    );
  }

  /** @param {string} id */
  async function renderPlayer(id) {
    const token = ++renderToken;
    if (!/^Q\d+$/.test(id)) {
      show(h("div", { class: "message message-error" }, h("p", { text: "選手のIDが正しくありません。" })));
      return;
    }
    show(loading("所属履歴を調べています…"));
    try {
      let data = storage.getCache("player:" + id);
      if (!data) {
        const [player] = await api.fetchCandidates([id]);
        if (!player) throw new Error("not-found");
        // ウィキペディアと写真は、取れなくても結果を出したいので失敗を個別に受け止める
        const [stints, wiki, image] = await Promise.all([
          api.fetchWikidataCareer(id),
          api.fetchWikipediaSeasons(player.jawiki).then(
            (rows) => ({ rows, failed: false }),
            () => ({ rows: [], failed: true })
          ),
          api.fetchImageInfo(player.imageFile).catch(() => null),
        ]);
        if (token !== renderToken) return;
        setLoadingText("英語版ウィキペディアのシーズン記事・大会メンバー記事も調べています…");
        const needs = parse.clubSeasonNeeds(stints, wiki.rows);
        const en = await api.fetchEnglishNumbers(player.enwiki, needs).then(
          (r) => Object.assign({ failed: false }, r),
          () => ({ clubSeasons: [], tournaments: [], failed: true })
        );
        if (token !== renderToken) return;
        setLoadingText("ほかの言語版ウィキペディア(イタリア語・スペイン語・フランス語など)も調べています…");
        const others = await api.fetchOtherLanguageNumbers(id, needs, en.clubSeasons).then(
          (list) => ({ list, failed: false }),
          () => ({ list: [], failed: true })
        );
        en.clubSeasons = en.clubSeasons.concat(others.list);
        data = {
          player,
          career: parse.buildCareer(stints, wiki.rows, en),
          wikiFailed: wiki.failed,
          enFailed: en.failed,
          othersFailed: others.failed,
          image,
        };
        if (!wiki.failed && !en.failed && !others.failed) storage.setCache("player:" + id, data);
      }
      if (token !== renderToken) return;
      storage.addHistory(id, data.player.name);
      document.title = data.player.name + "の背番号 - 背番号ヒストリー";
      if (!input.value) input.value = data.player.name;
      show(playerView(data));
    } catch (err) {
      if (token !== renderToken) return;
      if (err instanceof Error && err.message === "not-found") {
        show(h("div", { class: "message" }, h("p", { text: "この選手の情報が見つかりませんでした。" })));
      } else {
        show(errorBox(err, () => renderPlayer(id)));
      }
    }
  }

  function playerView(data) {
    const { player, career, image, wikiFailed } = data;
    const wikidataUrl = "https://www.wikidata.org/wiki/" + player.id;
    const wikiUrl = player.jawiki ? "https://ja.wikipedia.org/wiki/" + encodeURIComponent(player.jawiki) : null;
    const facts = [
      player.birthYear ? player.birthYear + "年生まれ" : null,
      player.positions.length ? player.positions.join("・") : null,
      player.countries.length ? player.countries.join("・") : null,
    ].filter(Boolean);

    const profile = h(
      "section",
      { class: "card profile" },
      image
        ? h(
            "figure",
            { class: "photo" },
            h("img", { src: image.thumbUrl, alt: player.name + "の写真", loading: "lazy", width: "120" }),
            h("figcaption", { class: "small muted" }, "写真: ", image.artist, " / ", extLink(image.pageUrl, image.license))
          )
        : null,
      h(
        "div",
        { class: "profile-body" },
        h("h2", { class: "player-name", text: player.name }),
        player.description ? h("p", { class: "muted", text: player.description }) : null,
        facts.length ? h("p", { text: facts.join(" / ") }) : null,
        h(
          "p",
          { class: "small links" },
          extLink(wikidataUrl, "Wikidataで見る"),
          wikiUrl ? extLink(wikiUrl, "ウィキペディアで見る") : null
        )
      )
    );

    /** 行ごとの出典リンク */
    const sourceLink = (r) => {
      if (r.source === "wiki" && r.sourceTitle) {
        const lang = /^[a-z]{2,3}$/.test(r.sourceLang || "") ? r.sourceLang : "en";
        return extLink(
          "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(r.sourceTitle.replace(/ /g, "_")),
          parse.LANG_NAMES[lang] || lang + "版"
        );
      }
      if (r.source === "wikipedia" && wikiUrl) return extLink(wikiUrl, "日本語版");
      return extLink(wikidataUrl, "Wikidata");
    };

    const warnings = [
      wikiFailed ? "ウィキペディア日本語版から成績表を取得できませんでした。" : null,
      data.enFailed ? "英語版ウィキペディアから取得できませんでした。" : null,
      data.othersFailed ? "ほかの言語版ウィキペディアから取得できませんでした。" : null,
    ].filter(Boolean);

    return h(
      "div",
      null,
      h("p", { class: "back" }, h("a", { href: "#/" }, "← トップに戻る")),
      profile,
      warnings.length
        ? h(
            "div",
            { class: "message message-warn", role: "status" },
            warnings.map((w) => h("p", { text: w })),
            h("p", { class: "small", text: "取得できた情報だけを表示しています。時間をおいて開き直すと、取得し直します。" })
          )
        : null,
      h(
        "section",
        { class: "card" },
        h("h3", { text: "クラブ" }),
        career.clubs.length
          ? careerTable(career.clubs, sourceLink)
          : h("p", { class: "muted", text: "クラブの所属履歴が見つかりませんでした。" })
      ),
      // 代表は大会ごとの背番号だけを出す(所属期間は出さない)
      career.hasNational || career.tournaments.length
        ? h(
            "section",
            { class: "card" },
            h("h3", { text: "代表(大会ごとの背番号)" }),
            career.tournaments.length
              ? careerTable(career.tournaments, sourceLink, "大会")
              : h("p", { class: "small muted", text: "代表の背番号は大会ごとに変わります。大会のメンバー記事が見つからなかったため、大会ごとの背番号は表示できません。" })
          )
        : null,
      h(
        "div",
        { class: "small muted disclaimer" },
        h("p", { text: "※ 公開データをもとに表示しています。抜けや誤りがある場合があります。「不明」は、どの取得元にも背番号の記載が見つからなかったことを表します。" }),
        h("p", { text: "出典: 日本語版=ウィキペディア日本語版の成績表 / 英語版・イタリア語版など=各言語版ウィキペディアのシーズン記事・大会メンバー記事 / Wikidata=Wikidataの所属情報" })
      )
    );
  }

  /**
   * @param {Array<any>} rows
   * @param {(row:any) => Node} sourceLink
   * @param {string} [teamHeader]
   */
  function careerTable(rows, sourceLink, teamHeader) {
    return h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "career" },
        h(
          "thead",
          null,
          h(
            "tr",
            null,
            h("th", { scope: "col", text: "期間" }),
            h("th", { scope: "col", text: teamHeader || "チーム" }),
            h("th", { scope: "col", class: "num-col", text: "背番号" }),
            h("th", { scope: "col", class: "src-col", text: "出典" })
          )
        ),
        h(
          "tbody",
          null,
          rows.map((r) =>
            h(
              "tr",
              null,
              h("td", { class: "period", text: r.period }),
              h(
                "td",
                { class: "team" },
                r.team,
                r.isLoan ? h("span", { class: "tag tag-loan", text: "レンタル" }) : null,
                r.note ? h("span", { class: "tag", text: r.note }) : null
              ),
              h(
                "td",
                { class: "num-col" },
                r.number
                  ? h("span", { class: "jersey", "aria-label": "背番号" + r.number, text: r.number })
                  : h("span", { class: "unknown", text: "不明" })
              ),
              h("td", { class: "src-col small" }, sourceLink(r))
            )
          )
        )
      )
    );
  }

  // ---------- 画面の切り替え ----------

  function route() {
    const hash = location.hash || "#/";
    const player = /^#\/player\/(Q\d+)$/.exec(hash);
    if (player) return renderPlayer(player[1]);
    if (hash.startsWith("#/search?")) {
      const params = new URLSearchParams(hash.slice("#/search?".length));
      return renderSearch(params.get("q") || "", params.get("c"), params.get("t"));
    }
    renderToken++;
    renderHome();
  }

  /** 入力欄にメッセージを出す(ブラウザの吹き出し) */
  function invalid(el, message) {
    el.setCustomValidity(message);
    el.reportValidity();
  }

  let submitting = false;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return;
    const q = input.value.trim();
    const countryText = countryInput.value.trim();
    const teamText = teamInput.value.trim();
    // 選手名は、所属チームを入れたときだけ省ける
    if (!q && !teamText) {
      invalid(input, "選手名か所属チームを入れてください");
      return;
    }
    // 国籍・所属チームは空欄でもよい。文字があるのに当たらないときは知らせる
    const country = countryText ? countries.findCountry(countryText) : null;
    if (countryText && !country) {
      invalid(countryInput, "国籍は一覧から選んでください(空欄でも検索できます)");
      return;
    }
    let team = null;
    if (teamText) {
      submitting = true;
      try {
        team = await resolveTeam(teamText);
      } catch (err) {
        invalid(teamInput, "所属チームを確かめられませんでした。通信を確認して、もう一度お試しください");
        return;
      } finally {
        submitting = false;
      }
      if (!team) {
        invalid(teamInput, "所属チームは候補から選んでください(空欄でも検索できます)");
        return;
      }
    }
    const countryId = country ? country.id : null;
    const teamId = team ? team.id : null;
    const next = searchHash(q, countryId, teamId);
    if (location.hash === next) renderSearch(q, countryId, teamId);
    else location.hash = next;
  });

  // クリア: 選手名・国籍・所属チームの入力を消す(表示中の画面はそのまま)
  const clearButton = /** @type {HTMLButtonElement} */ (document.getElementById("clear-button"));
  clearButton.addEventListener("click", () => {
    clearTimeout(teamSuggestTimer);
    for (const el of [input, countryInput, teamInput]) {
      el.value = "";
      el.setCustomValidity("");
    }
    teamList.replaceChildren();
    input.focus();
  });

  input.addEventListener("input", () => input.setCustomValidity(""));
  countryInput.addEventListener("input", () => countryInput.setCustomValidity(""));

  window.addEventListener("hashchange", route);
  route();
})();
