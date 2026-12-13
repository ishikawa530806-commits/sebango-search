"use strict";
/*
 * js/parse.js のテスト。tests/index.html をブラウザで開くと実行される。
 * 実際のAPIは呼ばず、tests/fixtures.js に保存したレスポンスを使う。
 */
(function () {
  const P = window.Sebango.parse;
  const F = window.SebangoFixtures;
  const tests = [];

  function test(name, fn) {
    tests.push({ name, fn });
  }

  function eq(actual, expected, label) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e) throw new Error((label ? label + ": " : "") + "期待値 " + e + " / 実際 " + a);
  }

  function ok(cond, label) {
    if (!cond) throw new Error(label || "条件を満たしていません");
  }

  // ---------- 小さな関数 ----------

  test("yearOf: 日時から年を取り出す", () => {
    eq(P.yearOf("2005-01-01T00:00:00Z"), 2005);
    eq(P.yearOf(""), null);
    eq(P.yearOf(null), null);
  });

  test("normalizeNumber: 背番号として読めるものだけ通す", () => {
    eq(P.normalizeNumber("10"), "10");
    eq(P.normalizeNumber(" 7 "), "7");
    eq(P.normalizeNumber("02"), "02");
    eq(P.normalizeNumber("-"), null);
    eq(P.normalizeNumber(""), null);
    eq(P.normalizeNumber("1234"), null);
  });

  test("parseSeason: 年度の書き方を読む", () => {
    eq(P.parseSeason("2010"), { start: 2010, end: 2010 });
    eq(P.parseSeason("2007-08"), { start: 2007, end: 2008 });
    eq(P.parseSeason("1999-00"), { start: 1999, end: 2000 });
    eq(P.parseSeason("2013-2014"), { start: 2013, end: 2014 });
    eq(P.parseSeason("2020/21"), { start: 2020, end: 2021 });
    eq(P.parseSeason("通算"), null);
  });

  test("formatYears: 期間の表示", () => {
    eq(P.formatYears(2014, 2017), "2014〜2017");
    eq(P.formatYears(2024, 2024), "2024");
    eq(P.formatYears(2023, null), "2023〜");
    eq(P.formatYears(null, null), "期間不明");
  });

  // ---------- 検索・候補 ----------

  test("parseSearchIds: 全文検索の結果からIDを取り出す", () => {
    const ids = P.parseSearchIds(F.searchMessi);
    ok(ids.length > 0, "1件以上");
    eq(ids[0], "Q615", "先頭はメッシ");
    ok(ids.every((id) => /^Q\d+$/.test(id)), "すべてQ番号");
  });

  test("parseCandidates: 重複する行を選手ごとにまとめ、指定の順に並べる", () => {
    const list = P.parseCandidates(F.candidates, ["Q202054", "Q615", "Q191138"]);
    eq(list.map((c) => c.id), ["Q202054", "Q615", "Q191138"]);
    const messi = list[1];
    eq(messi.name, "リオネル・メッシ");
    eq(messi.birthYear, 1987);
    eq(messi.positions, ["フォワード", "ミッドフィールダー"]);
    ok(messi.countries.includes("アルゼンチン"), "国籍にアルゼンチン");
    eq(messi.jawiki, "リオネル・メッシ");
    ok(messi.imageFile && /\.jpg$/i.test(messi.imageFile), "画像のファイル名");
    ok(!/%20/.test(messi.imageFile), "ファイル名はデコード済み");
  });

  test("playerSearchQuery: 名前・国籍・所属チームのうち、あるものだけ条件にする", () => {
    eq(P.playerSearchQuery("本田", [], null), "本田 haswbstatement:P106=Q937857");
    eq(P.playerSearchQuery("Silva", ["Q155"], null), "Silva haswbstatement:P106=Q937857 haswbstatement:P27=Q155");
    eq(P.playerSearchQuery("Kane", ["Q145", "Q21"], null), "Kane haswbstatement:P106=Q937857 haswbstatement:P27=Q145|P27=Q21", "国籍はどれか");
    eq(P.playerSearchQuery("本田", [], "Q170566"), "本田 haswbstatement:P106=Q937857 haswbstatement:P54=Q170566");
    eq(P.playerSearchQuery("", ["Q155"], "Q218883"), "haswbstatement:P106=Q937857 haswbstatement:P27=Q155 haswbstatement:P54=Q218883", "名前なし(チームだけ)");
  });

  test("playerSearchQuery: 検索の命令になる文字やIDでない値は入れない", () => {
    eq(P.playerSearchQuery('本田" haswbstatement:P31=Q5 -中村', ["Q155 OR x"], "Q1|Q2"), "本田 haswbstatement P31=Q5 中村 haswbstatement:P106=Q937857");
    eq(P.playerSearchQuery("  Lionel   Messi  ", null, null), "Lionel Messi haswbstatement:P106=Q937857", "空白をまとめる");
  });

  test("teamSearchQueries: * 付きと * なしの2つを作り、どちらもサッカーのチームに絞る", () => {
    const [wild, plain] = P.teamSearchQueries("バルセ");
    ok(wild.startsWith("バルセ* "), "1つめは最後の語に *");
    ok(plain.startsWith("バルセ haswbstatement:"), "2つめは * なし");
    for (const q of [wild, plain]) {
      ok(q.includes("haswbstatement:P641=Q2736"), "競技がサッカー");
      ok(/haswbstatement:P31=Q476028\|P31=/.test(q), "種類がクラブ・チーム・代表のどれか");
    }
    ok(P.teamSearchQueries("Real Madr")[0].startsWith("Real Madr* "), "複数の語");
    ok(P.teamSearchQueries("鹿島*")[0].startsWith("鹿島* "), "入力の * は二重にしない");
    eq(P.teamSearchQueries(""), []);
    eq(P.teamSearchQueries(' "*: '), [], "記号だけなら探さない");
  });

  test("mergeIds: 前の結果を優先して、重なりなく上限まで合わせる", () => {
    eq(P.mergeIds([["Q1", "Q2"], ["Q2", "Q3", "Q4"]], 10), ["Q1", "Q2", "Q3", "Q4"]);
    eq(P.mergeIds([[], ["Q5"]], 10), ["Q5"], "片方が空でもよい");
    eq(P.mergeIds([["Q1", "Q2"], ["Q3"]], 2), ["Q1", "Q2"], "上限まで");
  });

  test("parseTeamOptions: 名前と説明を取り、同じ名前のチームはIDを付けて区別する", () => {
    const resp = {
      entities: {
        Q170566: { id: "Q170566", labels: { ja: { value: "サッカー日本代表" } }, descriptions: { ja: { value: "日本の男子サッカーナショナルチーム" } } },
        Q1: { id: "Q1", labels: { ja: { value: "CRフラメンゴ" } }, descriptions: { ja: { value: "ブラジルのサッカークラブ" } } },
        Q2: { id: "Q2", labels: { en: { value: "CRフラメンゴ" } }, descriptions: {} },
        Q3: { id: "Q3", labels: { en: { value: "Boca Juniors women" } } },
        Q4: { id: "Q4", labels: {} },
        Q5: { id: "Q5", missing: "" },
      },
    };
    eq(P.parseTeamOptions(["Q170566", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6"], resp), [
      { id: "Q170566", label: "サッカー日本代表", description: "日本の男子サッカーナショナルチーム" },
      { id: "Q1", label: "CRフラメンゴ(Q1)", description: "ブラジルのサッカークラブ" },
      { id: "Q2", label: "CRフラメンゴ(Q2)", description: "" },
      { id: "Q3", label: "Boca Juniors women", description: "" },
    ]);
    eq(P.parseTeamOptions(["Q1"], null), [], "レスポンスが空でも落ちない");
  });

  test("sortCandidatesByBirth: 若い順に並べ、生年不明は最後、同じ年は元の順", () => {
    const list = [
      { id: "Q1", birthYear: 1987 },
      { id: "Q2", birthYear: null },
      { id: "Q3", birthYear: 2001 },
      { id: "Q4", birthYear: 1987 },
      { id: "Q5" },
      { id: "Q6", birthYear: 1995 },
    ];
    eq(P.sortCandidatesByBirth(list).map((c) => c.id), ["Q3", "Q6", "Q1", "Q4", "Q2", "Q5"]);
    eq(list[0].id, "Q1", "元の配列は変えない");
    eq(P.sortCandidatesByBirth([]), []);
    eq(P.sortCandidatesByBirth(null), [], "配列でなくても落ちない");
    const real = P.sortCandidatesByBirth(P.parseCandidates(F.candidates, ["Q202054", "Q615", "Q191138"]));
    const years = real.map((c) => c.birthYear).filter((y) => y != null);
    eq(years, years.slice().sort((a, b) => b - a), "保存したレスポンスでも生年の新しい順");
  });

  test("parseCandidates: 空のレスポンスでも落ちない", () => {
    eq(P.parseCandidates({}), []);
    eq(P.parseCandidates(null), []);
  });

  // ---------- Wikidataの所属履歴 ----------

  test("parseWikidataCareer: 所属を開始年順に並べ、代表を見分ける", () => {
    const stints = P.parseWikidataCareer(F.careerHonda);
    ok(stints.length >= 10, "10件以上");
    const years = stints.map((s) => s.startYear).filter((y) => y != null);
    eq(years, years.slice().sort((a, b) => a - b), "開始年の昇順");
    const japan = stints.find((s) => s.team === "サッカー日本代表");
    ok(japan && japan.isNational, "日本代表は代表扱い");
    const milan = stints.find((s) => s.team === "ACミラン");
    ok(milan && !milan.isNational, "ACミランはクラブ扱い");
    eq([milan.startYear, milan.endYear], [2014, 2017]);
  });

  test("parseWikidataCareer: 背番号がある所属は拾う(メッシ)", () => {
    const stints = P.parseWikidataCareer(F.careerMessi);
    const psg = stints.find((s) => /パリ・サンジェルマン/.test(s.team));
    eq(psg.numbers, ["30"]);
    const miami = stints.find((s) => /インテル・マイアミ/.test(s.team));
    eq(miami.numbers, ["10"]);
    eq(miami.endYear, null, "在籍中は終了年なし");
  });

  // ---------- ウィキペディアの成績表 ----------

  test("parseWikipediaStats: 国内の表から年度・クラブ・背番号を取り出す(本田圭佑)", () => {
    const rows = P.parseWikipediaStats(F.wikiHonda.parse.text);
    const domestic = rows.filter((r) => r.scope === "domestic");
    ok(domestic.length >= 20, "20年度以上");
    eq(domestic[0], { season: "2004", startYear: 2004, endYear: 2004, club: "名古屋グランパスエイト", number: "39", scope: "domestic" });
    // rowspan で省略された背番号も、上の行の値で埋まる
    const y2006 = domestic.find((r) => r.season === "2006");
    eq([y2006.club, y2006.number], ["名古屋グランパスエイト", "24"]);
    const pachuca = domestic.find((r) => r.season === "2017-18");
    eq([pachuca.club, pachuca.number], ["CFパチューカ", "02"]);
    ok(!rows.some((r) => /通算/.test(r.club)), "通算の行は入れない");
  });

  test("parseWikipediaStats: 国際大会の表も見分ける(本田圭佑のCL)", () => {
    const rows = P.parseWikipediaStats(F.wikiHonda.parse.text);
    const intl = rows.filter((r) => r.scope === "international");
    ok(intl.some((r) => r.club === "PFC CSKAモスクワ" && r.number === "18"), "CSKAの18番");
  });

  test("parseWikipediaStats: 背番号の列がない表は使わない(メッシ)", () => {
    eq(P.parseWikipediaStats(F.wikiMessi.parse.text), []);
    eq(P.parseWikipediaStats(""), []);
  });

  test("mergeSeasonRows: 同じ表を2回読んでも行が重ならない", () => {
    const rows = P.parseWikipediaStats(F.wikiHonda.parse.text);
    const once = P.mergeSeasonRows(rows);
    const twice = P.mergeSeasonRows(rows.concat(rows));
    eq(twice.map((r) => [r.period, r.team, r.number]), once.map((r) => [r.period, r.team, r.number]));
  });

  test("parseWikipediaStats: 列の見出しに「国際大会」があるだけの表は国内扱い、年度の – は - にそろえる", () => {
    const html =
      '<table><tr><th>シーズン</th><th>クラブ</th><th>背番号</th><th>リーグ</th><th>国際大会</th></tr>' +
      "<tr><td>1996–97</td><td><a title=\"レアル・マドリード\">R・マドリード</a></td><td>7</td><td>30</td><td>5</td></tr></table>";
    eq(P.parseWikipediaStats(html), [{ season: "1996-97", startYear: 1996, endYear: 1997, club: "レアル・マドリード", number: "7", scope: "domestic" }]);
  });

  test("mergeSeasonRows: 同じクラブ・同じ背番号の年度をまとめる", () => {
    const rows = P.parseWikipediaStats(F.wikiHonda.parse.text);
    const merged = P.mergeSeasonRows(rows);
    const pick = (team) => merged.filter((r) => r.team === team).map((r) => [r.period, r.number, r.note]);
    eq(pick("名古屋グランパスエイト"), [["2004", "39", ""], ["2005〜2007", "24", ""]]);
    eq(pick("VVVフェンロー"), [["2007-08", "29", ""], ["2008-09〜2009-10", "10", ""]]);
    eq(pick("ACミラン"), [["2013-14〜2016-17", "10", ""]]);
    // CLだけ18番だったことは「国際大会のみ」として残す
    // 並びは開始年順なので、2009-10のCLが先に来る
    eq(pick("PFC CSKAモスクワ"), [["2009-10", "18", "国際大会のみ"], ["2010〜2013-14", "7", ""]]);
  });

  test("buildCareer: 成績表があればクラブはウィキペディア。代表は所属があるかだけ", () => {
    const career = P.buildCareer(
      P.parseWikidataCareer(F.careerHonda),
      P.parseWikipediaStats(F.wikiHonda.parse.text)
    );
    eq(career.clubSource, "wikipedia");
    ok(career.clubs.every((r) => r.source === "wikipedia"));
    eq(career.hasNational, true, "日本代表の所属がある");
    ok(!("national" in career), "代表の所属期間は返さない");
    ok(career.clubs.every((r) => r.team !== "サッカー日本代表"), "代表はクラブの表に入らない");
  });

  test("buildCareer: 成績表がなければクラブもWikidata(メッシ)", () => {
    const career = P.buildCareer(P.parseWikidataCareer(F.careerMessi), P.parseWikipediaStats(F.wikiMessi.parse.text));
    eq(career.clubSource, "wikidata");
    const barca = career.clubs.find((r) => r.team === "FCバルセロナ");
    eq([barca.period, barca.number], ["2004〜2021", "10"]);
    const barcaB = career.clubs.find((r) => r.team === "FCバルセロナB");
    eq(barcaB.number, null, "背番号がない所属は null(画面では「不明」)");
  });

  test("buildCareer: データが何もなくても落ちない", () => {
    eq(P.buildCareer([], []), { clubs: [], tournaments: [], hasNational: false, clubSource: null });
  });

  // ---------- 国籍 ----------

  const C = window.Sebango.countries;

  test("findCountry: 日本語名・英語名・ほかの呼び方で国が見つかる", () => {
    eq(C.findCountry("ブラジル").id, "Q155");
    eq(C.findCountry("brazil").id, "Q155", "大文字小文字は問わない");
    eq(C.findCountry(" Argentina ").id, "Q414", "前後の空白は無視");
    eq(C.findCountry("ぶらじる").id, "Q155", "ひらがなでもよい");
    eq(C.findCountry("ｱﾙｾﾞﾝﾁﾝ").id, "Q414", "半角カナでもよい");
    eq(C.findCountry("大韓民国").id, "Q884", "正式名でもよい");
    eq(C.findCountry("ボスニアヘルツェゴビナ").id, "Q225", "中黒がなくてもよい");
  });

  test("findCountry: 一覧にない文字や空欄は null", () => {
    eq(C.findCountry(""), null);
    eq(C.findCountry("   "), null);
    eq(C.findCountry("ブラ"), null, "途中までの文字では決めない");
    eq(C.findCountry("アトランティス"), null);
  });

  test("findCountry: イングランドなどはイギリス(Q145)の国籍でも探す", () => {
    const england = C.findCountry("イングランド");
    eq(england.id, "Q21");
    eq(england.p27, ["Q145", "Q21"]);
    eq(C.findCountry("United Kingdom").p27, ["Q145"]);
  });

  test("COUNTRIES: 日本が先頭、IDは重ならず、どれもWikidataのIDの形", () => {
    eq(C.COUNTRIES[0].id, "Q17");
    const ids = C.COUNTRIES.map((c) => c.id);
    eq(new Set(ids).size, ids.length, "IDが重ならない");
    ok(C.COUNTRIES.every((c) => /^Q\d+$/.test(c.id) && c.p27.length && c.p27.every((p) => /^Q\d+$/.test(p))), "IDの形");
    const names = C.COUNTRIES.map((c) => c.ja);
    eq(new Set(names).size, names.length, "日本語名が重ならない");
    eq(C.findCountryById("Q155").ja, "ブラジル");
    eq(C.findCountryById("Q999999"), null);
    eq(C.findCountryById(null), null);
  });

  // ---------- 英語版ウィキペディア ----------

  const E = window.SebangoFixturesEn;

  test("parseSeasonTitle: シーズン記事の題名を読む", () => {
    eq(P.parseSeasonTitle("2005–06 FC Barcelona season"), { season: "2005-06", startYear: 2005, endYear: 2006, club: "FC Barcelona" });
    eq(P.parseSeasonTitle("2010 Yokohama F. Marinos season"), { season: "2010", startYear: 2010, endYear: 2010, club: "Yokohama F. Marinos" });
    eq(P.parseSeasonTitle("Riyadh Season"), null);
    eq(P.parseSeasonTitle("List of FC Barcelona seasons"), null);
  });

  test("parseWikitextNumbers: 選手一覧のテンプレートから読む(注釈や得点の行は無視)", () => {
    eq(P.parseWikitextNumbers(E.barca0506, "Lionel Messi"), ["19"]);
    eq(P.parseWikitextNumbers(E.psg2223, "Lionel Messi"), ["30"]);
    eq(P.parseWikitextNumbers(E.barca0910, "Lionel Messi"), ["10"], "fb si player の n=");
    eq(P.parseWikitextNumbers(E.barca0910, "Zlatan Ibrahimović"), ["9"], "記号を含む名前");
  });

  test("parseWikitextNumbers: 代表のテンプレート(中にテンプレートを含む)から読む", () => {
    eq(P.parseWikitextNumbers(E.wc2010, "Keisuke Honda"), ["18"]);
    eq(P.parseWikitextNumbers(E.wc2010, "Shunsuke Nakamura"), ["10"]);
    eq(P.parseWikitextNumbers(E.wc2010, "Kengo Nakamura"), ["14"], "似た名前と取り違えない");
    eq(P.parseWikitextNumbers(E.wc2010, "keisuke Honda"), ["18"], "先頭の大文字小文字は区別しない");
    eq(P.parseWikitextNumbers(E.wc2010, "Keisuke_Honda"), ["18"], "空白と _ は同じ");
  });

  test("parseWikitextNumbers: 見出しに No. がある表から読む", () => {
    eq(P.parseWikitextNumbers(E.marinos2010, "Shunsuke Nakamura"), ["25"]);
  });

  test("parseWikitextNumbers: 見出しに No. がない表の数字は使わない", () => {
    eq(P.parseWikitextNumbers(E.noNumberHeader, "Shunsuke Nakamura"), []);
    eq(P.parseWikitextNumbers(E.barca0506, "Someone Else"), []);
    eq(P.parseWikitextNumbers("", "Lionel Messi"), []);
  });

  test("tournamentName: 日本語版の記事名があればそれを使う", () => {
    eq(P.tournamentName("2010 FIFA World Cup squads", "2010 FIFAワールドカップ参加チーム"), { year: 2010, name: "2010 FIFAワールドカップ" });
    eq(P.tournamentName("Football at the 2008 Summer Olympics – Men's team squads", null), { year: 2008, name: "Football at the 2008 Summer Olympics" });
    ok(P.isClubTournament("2011 FIFA Club World Cup squads"), "クラブの大会は除く");
    ok(!P.isClubTournament("2011 AFC Asian Cup squads"), "代表の大会は除かない");
  });

  test("parseRevisions: 本文と日本語版の記事名を取り出し、存在しない記事は除く", () => {
    eq(P.parseRevisions(E.revisionsResp), [{ title: "2010 FIFA World Cup squads", content: "(wc2010)", jaTitle: "2010 FIFAワールドカップ参加チーム" }]);
    eq(P.parseRevisions({}), []);
  });

  // Wikidataの所属(英語版の記事名つき)の例
  const stint = (o) => Object.assign({ teamId: "Q1", teamJa: null, teamEn: null, startYear: null, endYear: null, startDate: null, numbers: [], isNational: false, isLoan: false }, o);
  const messiStints = [
    stint({ team: "FCバルセロナ", teamId: "Q7156", teamEn: "FC Barcelona", startYear: 2004, endYear: 2021, numbers: ["10"] }),
    stint({ team: "FCバルセロナB", teamId: "Q10467", teamEn: "FC Barcelona B", startYear: 2004, endYear: 2005 }),
    stint({ team: "パリ・サンジェルマンFC", teamId: "Q483020", teamEn: "Paris Saint-Germain FC", startYear: 2021, endYear: 2023 }),
  ];

  test("clubSeasonNeeds / filterSeasonTitles: 所属していたクラブ・期間のシーズン記事だけを選ぶ", () => {
    const needs = P.clubSeasonNeeds(messiStints, [], 2026);
    eq(needs, [
      { teamEn: "FC Barcelona", teamId: "Q7156", from: 2004, to: 2021 },
      { teamEn: "FC Barcelona B", teamId: "Q10467", from: 2004, to: 2005 },
      { teamEn: "Paris Saint-Germain FC", teamId: "Q483020", from: 2021, to: 2023 },
    ]);
    const titles = ["2005–06 FC Barcelona season", "2004–05 FC Barcelona B season", "2022–23 Paris Saint-Germain FC season", "2018–19 Paris Saint-Germain FC season", "2017–18 Chelsea F.C. season"];
    eq(P.filterSeasonTitles(titles, needs), ["2005–06 FC Barcelona season", "2004–05 FC Barcelona B season", "2022–23 Paris Saint-Germain FC season"]);
  });

  test("buildCareer: Wikidataの長い期間の背番号を、英語版のシーズンごとの番号で細かくする", () => {
    const season = (title, no) => P.readClubSeason({ title, content: "{{Fs player|no=" + no + "|nat=ARG|pos=FW|name=[[Lionel Messi]]}}" }, "Lionel Messi");
    const clubSeasons = [
      season("2004–05 FC Barcelona season", 30),
      season("2005–06 FC Barcelona season", 19),
      season("2006–07 FC Barcelona season", 19),
      season("2008–09 FC Barcelona season", 10),
      season("2009–10 FC Barcelona season", 10),
    ];
    const career = P.buildCareer(messiStints, [], { clubSeasons, tournaments: [] });
    const barca = career.clubs.filter((r) => r.team === "FCバルセロナ");
    eq(barca.map((r) => [r.period, r.number, r.sourceTitle]), [
      ["2004-05", "30", "2004–05 FC Barcelona season"],
      ["2005-06〜2006-07", "19", "2005–06 FC Barcelona season"],
      ["2008-09〜2009-10", "10", "2008–09 FC Barcelona season"],
    ]);
  });

  test("buildCareer: 背番号がないWikidataの所属を、英語版のシーズン記事で補う", () => {
    const clubSeasons = [P.readClubSeason({ title: "2022–23 Paris Saint-Germain FC season", content: E.psg2223 }, "Lionel Messi")];
    const career = P.buildCareer(messiStints, [], { clubSeasons, tournaments: [] });
    const psg = career.clubs.filter((r) => r.team === "パリ・サンジェルマンFC");
    eq(psg.map((r) => [r.period, r.number, r.source, r.sourceTitle]), [["2022-23", "30", "wiki", "2022–23 Paris Saint-Germain FC season"]]);
    const barcaB = career.clubs.find((r) => r.team === "FCバルセロナB");
    eq([barcaB.number, barcaB.source], [null, "wikidata"], "見つからない所属はそのまま");
  });

  test("buildCareer: 日本語版の成績表で背番号がない年度を、英語版で補う", () => {
    const seasonRows = [
      { season: "2009", startYear: 2009, endYear: 2009, club: "横浜F・マリノス", number: "10", scope: "domestic" },
      { season: "2010", startYear: 2010, endYear: 2010, club: "横浜F・マリノス", number: null, scope: "domestic" },
    ];
    const stints = [stint({ team: "横浜F・マリノス", teamJa: "横浜F・マリノス", teamEn: "Yokohama F. Marinos", startYear: 2009, endYear: 2010 })];
    eq(P.clubSeasonNeeds(stints, seasonRows), [{ teamEn: "Yokohama F. Marinos", teamId: "Q1", from: 2010, to: 2010 }]);
    const clubSeasons = [P.readClubSeason({ title: "2010 Yokohama F. Marinos season", content: E.marinos2010 }, "Shunsuke Nakamura")];
    const career = P.buildCareer(stints, seasonRows, { clubSeasons, tournaments: [] });
    eq(career.clubs.map((r) => [r.period, r.number, r.source]), [["2009", "10", "wikipedia"], ["2010", "25", "wiki"]]);
  });

  test("buildCareer: 大会メンバー記事の背番号を年順に並べる", () => {
    const pages = [
      { title: "2014 FIFA World Cup squads", content: "{{nat fs g player|no=4|pos=MF|name=[[Keisuke Honda]]}}", jaTitle: "2014 FIFAワールドカップ参加チーム" },
      { title: "2010 FIFA World Cup squads", content: E.wc2010, jaTitle: "2010 FIFAワールドカップ参加チーム" },
      { title: "2006 FIFA World Cup squads", content: E.wc2010.replace(/Keisuke Honda/g, "Someone"), jaTitle: null },
      { title: "Copa América Centenario squads", content: "{{nat fs g player|no=7|name=[[Keisuke Honda]]}}", jaTitle: null },
    ];
    const tournaments = pages.map((p) => P.readTournament(p, "Keisuke Honda")).filter(Boolean);
    const career = P.buildCareer([], [], { clubSeasons: [], tournaments });
    eq(career.tournaments.map((r) => [r.period, r.team, r.number]), [
      ["2010", "2010 FIFAワールドカップ", "18"],
      ["2014", "2014 FIFAワールドカップ", "4"],
      ["年不明", "Copa América Centenario", "7"],
    ], "年が分からない大会は最後");
  });

  // ---------- 英語版以外の言語版 ----------

  test("parseWikitextNumbers: イタリア語版の Calciatore in rosa(n=)", () => {
    eq(P.parseWikitextNumbers(E.it0405, "Lionel Messi"), ["30"]);
    eq(P.parseWikitextNumbers(E.it0405, "Maxi López"), ["19"]);
  });

  test("parseWikitextNumbers: フランス語版の Feff joueur(prénom= と nom=)", () => {
    eq(P.parseWikitextNumbers(E.fr0506, "Lionel Messi"), ["19"]);
    eq(P.parseWikitextNumbers(E.fr0506, "Lionel Scaloni"), [], "名だけ同じ人と取り違えない");
  });

  test("parseWikitextNumbers: オランダ語版・スペイン語版の表(最初の列が背番号)", () => {
    eq(P.parseWikitextNumbers(E.nl0405, "Lionel Messi"), ["30"]);
    eq(P.parseWikitextNumbers(E.es1011, "Lionel Messi"), ["10"], "見出しが width 付きの #");
  });

  test("parseWikitextNumbers: ロシア語版の1セル1行の表(見出しは №.)", () => {
    eq(P.parseWikitextNumbers(E.ru1011, "Месси, Лионель"), ["10"]);
    eq(P.parseWikitextNumbers(E.ru1011, "Кркич, Боян"), ["9"]);
  });

  test("parseWikitextNumbers: 「#」(行番号)より「№」の列を使い、移籍の表は使わない", () => {
    eq(P.parseWikitextNumbers(E.ruTransfers, "Анри, Тьерри"), [], "退団者の表は使わない(親の見出しが「Ушли」)");
    const asSquad = E.ruTransfers.replace("=== Ушли ===", "=== Состав ===").replace("==== Лето ====", "");
    eq(P.parseWikitextNumbers(asSquad, "Анри, Тьерри"), ["14"], "# ではなく № の列");
  });

  test("parseWikitextNumbers: 表の外の「|goals1 = ...」(試合結果のテンプレート)は表の行として読まない", () => {
    const text = [E.marinos2010, "==Match results==", "{{Football box", "|goals1 = {{goal|79}} [[Shunsuke Nakamura|Nakamura]]", "}}"].join("\n");
    eq(P.parseWikitextNumbers(text, "Shunsuke Nakamura"), ["25"], "表の中の25だけ");
    const onlyBox = ['{| class="wikitable"', "!No.!!Player", "|-", "|1||[[Someone]]", "|}", "|goals1 = {{goal|79}} [[Shunsuke Nakamura|Nakamura]]"].join("\n");
    eq(P.parseWikitextNumbers(onlyBox, "Shunsuke Nakamura"), []);
  });

  test("parseSeasonItems: シーズンは英語のラベルから、なければ記事名の年から", () => {
    const items = P.parseSeasonItems(E.seasonItemsResp);
    eq(items.map((i) => [i.teamId, i.startYear, i.season, i.lang]), [
      ["Q7156", 2004, "2004-05", "it"],
      ["Q7156", 2004, "2004-05", "nl"],
      ["Q7156", 2005, "2005-06", "fr"],
      ["Q7156", 2010, "2010", "es"],
      ["Q7156", 1999, "1999-2000", "it"],
    ]);
  });

  test("pickOtherLanguageTargets: 未解決のシーズンごとに、言語の優先順で1つずつ選ぶ", () => {
    const items = P.parseSeasonItems(E.seasonItemsResp);
    const needs = [{ teamEn: "FC Barcelona", teamId: "Q7156", from: 2004, to: 2021 }];
    const titles = { it: "Lionel Messi", fr: "Lionel Messi", nl: "Lionel Messi", es: "Lionel Messi" };
    // 2005-06 は英語版で見つかった扱い
    const resolved = P.resolvedSeasonKeys(needs, [{ title: "2005–06 FC Barcelona season", season: "2005-06", startYear: 2005, club: "FC Barcelona", numbers: ["19"] }]);
    const r0 = P.pickOtherLanguageTargets(needs, items, resolved, titles, 0);
    eq(r0.map((t) => [t.startYear, t.lang]), [[2004, "it"], [2010, "es"]], "1回目: イタリア語版が先。期間外の1999年は選ばない");
    const r1 = P.pickOtherLanguageTargets(needs, items, resolved, titles, 1);
    eq(r1.map((t) => [t.startYear, t.lang]), [[2004, "nl"]], "2回目: 次の言語版");
    eq(P.pickOtherLanguageTargets(needs, items, resolved, { ru: "Месси, Лионель" }, 0), [], "選手の記事がない言語版は選ばない");
  });

  test("buildCareer: 他言語版のシーズンも出典の言語つきで行になる", () => {
    const items = P.parseSeasonItems(E.seasonItemsResp);
    const needs = [{ teamEn: "FC Barcelona", teamId: "Q7156", from: 2004, to: 2021 }];
    const [target] = P.pickOtherLanguageTargets(needs, items, new Set(), { it: "Lionel Messi" }, 0);
    const season = P.readOtherLanguageSeason({ title: target.title, content: E.it0405 }, "Lionel Messi", target);
    const career = P.buildCareer([messiStints[0]], [], { clubSeasons: [season], tournaments: [] });
    eq(career.clubs.map((r) => [r.period, r.team, r.number, r.sourceLang, r.sourceTitle]), [["2004-05", "FCバルセロナ", "30", "it", "Futbol Club Barcelona 2004-2005"]]);
    eq(P.parseSitelinks({ results: { bindings: [{ lang: { value: "ru" }, title: { value: "Месси, Лионель" } }] } }), { ru: "Месси, Лионель" });
  });

  // ---------- 実行 ----------

  const list = document.getElementById("results");
  let failed = 0;
  for (const t of tests) {
    const li = document.createElement("li");
    try {
      t.fn();
      li.className = "pass";
      li.textContent = "✔ " + t.name;
    } catch (e) {
      failed++;
      li.className = "fail";
      li.textContent = "✘ " + t.name;
      const pre = document.createElement("pre");
      pre.textContent = e && e.stack ? e.stack : String(e);
      li.append(pre);
    }
    list.append(li);
  }
  const summary = document.getElementById("summary");
  summary.textContent = failed ? failed + " 件失敗 / " + tests.length + " 件" : "すべて成功(" + tests.length + " 件)";
  summary.className = failed ? "fail" : "pass";
  window.__testResult = { total: tests.length, failed };
})();
