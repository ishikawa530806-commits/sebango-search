"use strict";
/*
 * 画面の表示と操作。
 * URLの # の後ろで画面を切り替える(ブラウザの「戻る」が使えるように)。
 *   #/                    検索画面
 *   #/search?q=名前       候補選択画面
 *   #/player/Q123         結果画面
 */
(function () {
  const S = (window.Sebango = window.Sebango || {});
  const { api, storage, parse } = S;

  const main = /** @type {HTMLElement} */ (document.getElementById("main"));
  const form = /** @type {HTMLFormElement} */ (document.getElementById("search-form"));
  const input = /** @type {HTMLInputElement} */ (document.getElementById("search-input"));

  /** 画面を切り替えるたびに増やす。古い通信の結果で画面を上書きしないため */
  let renderToken = 0;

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
    const history = storage.getHistory();
    show(
      h(
        "section",
        { class: "hero" },
        h("h2", { text: "選手の背番号の歴史を調べる" }),
        h(
          "p",
          { class: "muted" },
          "選手名を入れると、所属したチームと、そのときの背番号を表示します。日本語でも英語でも検索できます。"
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

  /** @param {string} query */
  async function renderSearch(query) {
    const token = ++renderToken;
    const q = query.trim();
    input.value = q;
    document.title = "「" + q + "」の検索結果 - 背番号ヒストリー";
    if (!q) {
      location.hash = "#/";
      return;
    }
    show(loading("「" + q + "」を検索しています…"));
    try {
      let candidates = storage.getCache("search:" + q);
      if (!candidates) {
        const ids = await api.searchPlayerIds(q);
        candidates = await api.fetchCandidates(ids);
        storage.setCache("search:" + q, candidates);
      }
      if (token !== renderToken) return;

      if (candidates.length === 0) {
        show(
          h(
            "div",
            { class: "message" },
            h("p", { text: "「" + q + "」に当てはまるサッカー選手が見つかりませんでした。" }),
            h("p", { class: "muted small", text: "フルネームや英語の表記(例: Kaoru Mitoma)でも試してみてください。" })
          )
        );
        return;
      }
      if (candidates.length === 1) {
        // 1人だけなら候補画面を飛ばす(「戻る」で検索画面に戻れるよう replace する)
        location.replace("#/player/" + candidates[0].id);
        return;
      }
      show(
        h("h2", { class: "page-title", text: "「" + q + "」の検索結果(" + (candidates.length >= 20 ? "上位20人" : candidates.length + "人") + ")" }),
        h(
          "p",
          { class: "muted small", text: candidates.length >= 20 ? "調べたい選手を選んでください。見つからないときは、フルネームで検索してください。" : "調べたい選手を選んでください。" }
        ),
        h("ul", { class: "candidates" }, candidates.map(candidateItem))
      );
    } catch (err) {
      if (token !== renderToken) return;
      show(errorBox(err, () => renderSearch(q)));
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
      career.national.length || career.tournaments.length
        ? h(
            "section",
            { class: "card" },
            h("h3", { text: "代表" }),
            career.tournaments.length
              ? [h("h4", { class: "subhead", text: "大会ごとの背番号" }), careerTable(career.tournaments, sourceLink, "大会")]
              : null,
            career.national.length
              ? [
                  h("h4", { class: "subhead", text: "所属期間" }),
                  // 代表の背番号は大会ごとに変わるので、所属期間の表には出さない
                  careerTable(career.national, sourceLink, "チーム", false),
                ]
              : null,
            career.tournaments.length
              ? null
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
   * @param {boolean} [showNumber] false なら背番号の列を出さない
   */
  function careerTable(rows, sourceLink, teamHeader, showNumber) {
    const withNumber = showNumber !== false;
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
            withNumber ? h("th", { scope: "col", class: "num-col", text: "背番号" }) : null,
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
              withNumber
                ? h(
                    "td",
                    { class: "num-col" },
                    r.number
                      ? h("span", { class: "jersey", "aria-label": "背番号" + r.number, text: r.number })
                      : h("span", { class: "unknown", text: "不明" })
                  )
                : null,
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
    const search = /^#\/search\?q=(.*)$/.exec(hash);
    if (search) {
      let q = "";
      try {
        q = decodeURIComponent(search[1]);
      } catch (e) {
        q = search[1];
      }
      return renderSearch(q);
    }
    renderToken++;
    renderHome();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) {
      input.focus();
      return;
    }
    const next = "#/search?q=" + encodeURIComponent(q);
    if (location.hash === next) renderSearch(q);
    else location.hash = next;
  });

  window.addEventListener("hashchange", route);
  route();
})();
