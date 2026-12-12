"use strict";
// 英語版ウィキペディアの記事(wikitext)から、テストに必要な部分だけを抜き出したもの(2026-12-12取得)。
window.SebangoFixturesEn = {
  // "2005–06 FC Barcelona season" の選手一覧(テンプレート形式)と得点の行
  barca0506: [
    "==Squad==",
    "{{football squad start}}",
    "{{football squad player|no=10|nat=BRA|pos=FW|name=[[Ronaldinho]]}}",
    "{{football squad player|no=19|nat=ARG|pos=FW|name=[[Lionel Messi]]}}{{efn|group=notes|Messi began the season as a member of the Barcelona B team, wearing number 30. During the season, he was promoted to the first team and given the number 19.}}",
    "{{football squad end}}",
    "|goals1=[[Samuel Eto'o|Eto'o]] {{goal|30}}<br />[[Lionel Messi|Messi]] {{goal|51}}",
  ].join("\n"),

  // "2022–23 Paris Saint-Germain FC season"(別名のテンプレート Fs player)
  psg2223: ["{{Fs start}}", "{{Fs player|no=30|nat=ARG|pos=FW|name=[[Lionel Messi]]}}", "{{Fs end}}", "*[[Lionel Messi|Messi]] {{goal|32}}"].join("\n"),

  // "2009–10 FC Barcelona season"(fb si player テンプレート。番号は n=、名前は p=)
  barca0910: [
    "==Squad==",
    "{{fb si header |age=y}}",
    "{{fb si player |bg=y |p=[[Zlatan Ibrahimović]]                       |eu=y |nb=SWE |n=9  |pos=FW |age={{Age|1981|10|03|2010|5|16}} |s=2009 |a=45  |g=21  |e=2014 |f=€46M}}",
    "{{fb si player |bg= |p=[[Lionel Messi]]                             |eu=y |nb=ARG |n=10 |pos=FW |age={{Age|1987|06|24|2010|5|16}} |s=2004 |a=213 |g=126 |e=2014 |f=YS |notes=Second nationality: Spain}}",
    "|league_top_scorer = <br>[[Lionel Messi]] (34)",
  ].join("\n"),

  // "2010 FIFA World Cup squads"(代表のテンプレート形式。中に別のテンプレートを含む)
  wc2010: [
    "===Japan===",
    "{{nat fs start}}",
    "{{nat fs player|no=10|pos=MF|name=[[Shunsuke Nakamura]]|age={{Birth date and age2|2010|6|11|1978|6|24|df=y}}|caps=97|club=[[Yokohama F. Marinos]]|clubnat=JPN}}",
    "{{nat fs player|no=14|pos=MF|name=[[Kengo Nakamura]]|age={{Birth date and age2|2010|6|11|1980|10|31|df=y}}|caps=47|club=[[Kawasaki Frontale]]|clubnat=JPN}}",
    "{{nat fs player|no=18|pos=MF|name=[[Keisuke Honda]]|age={{Birth date and age2|2010|6|11|1986|6|13|df=y}}|caps=15|club=[[PFC CSKA Moscow|CSKA Moscow]]|clubnat=RUS}}",
    "{{nat fs end}}",
  ].join("\n"),

  // "2010 Yokohama F. Marinos season"(表の形式。最初の列が No.)
  marinos2010: [
    "==Player statistics==",
    '{| class="wikitable" style="text-align:center;"',
    '!rowspan="2"|No.!!rowspan="2"|Pos.!!rowspan="2"|Player!!rowspan="2"|D.o.B. (Age)!!rowspan="2"|Height / Weight!!colspan="2"|[[2010 J.League Division 1|J.League 1]]!!colspan="2"|Total',
    "|-",
    "!Apps!!Goals!!Apps!!Goals",
    "|-",
    "|24||DF||[[Takashi Kanai]]||{{Birth date and age2|2010|3|6|1990|2|5}}||cm / kg||8||0||||",
    "|-",
    "|25||MF||[[Shunsuke Nakamura]]||{{Birth date and age2|2010|3|6|1978|6|24}}||cm / kg||32||5||||",
    "|}",
  ].join("\n"),

  // 見出しに No. がない表(出場数などの数字を背番号と間違えないこと)
  noNumberHeader: [
    '{| class="wikitable"',
    "!Apps!!Player!!Goals",
    "|-",
    "|32||[[Shunsuke Nakamura]]||5",
    "|}",
  ].join("\n"),

  // ---------- 英語版以外(各言語版のシーズン記事から抜き出したもの) ----------

  // イタリア語版 "Futbol Club Barcelona 2004-2005"(Calciatore in rosa テンプレート、番号は n=)
  it0405: [
    "{{Calciatore in rosa|n=19|nazione=ARG|nome=[[Maxi López]]|ruolo=A}}",
    "{{Calciatore in rosa|n=30|nazione=ARG|nome=[[Lionel Messi]]|ruolo=A}}",
    "|Marcatori 1 = [[Samuel Eto'o|Eto'o]] {{Goal|66}} <br> [[Lionel Messi|Messi]] {{Goal|90}}",
  ].join("\n"),

  // フランス語版 "Saison 2005-2006 du FC Barcelone"(リンクではなく prénom= と nom= で書く)
  fr0506: [
    "{{Feff joueur |num=19 |prénom=Lionel|nom=Messi|pos=Attaquant|jour=24|mois=6|an=1987|nat=Argentine}}",
    "* [[Lionel Messi]] : 6 buts",
  ].join("\n"),

  // オランダ語版 "FC Barcelona in het seizoen 2004/05"(1行の表、見出しは No.)
  nl0405: [
    '{| class="wikitable" style="font-size:85%;"',
    "!No.",
    "!Naam",
    "!Nationaliteit",
    "|-",
    "| 10 || [[Ronaldinho]] || {{BR}} || 21-03-1980",
    "|-",
    "| 30 || [[Lionel Messi]] || {{AR}} || 24-06-1987",
    "|}",
  ].join("\n"),

  // スペイン語版 "Anexo:Temporada 2010-11 del Fútbol Club Barcelona"(見出しは width 付きの #)
  es1011: [
    '{| class="wikitable" style="font-size: 95%;"',
    "|-align=center",
    '!width="30px"|#',
    '!width="40px"| Pos.',
    '!width="160px"| Nombre',
    "|-align=center",
    "| 9 || [[Delantero|DEL]] || {{bandera|ESP}} || [[Bojan Krkić]] || 20",
    "|-align=center",
    "| 10 || [[Delantero|DEL]] || {{bandera|Argentina}} || [[Lionel Messi]] || 24",
    "|}",
  ].join("\n"),

  // ロシア語版 "ФК «Барселона» в сезоне 2010/2011"(1セル1行の表、見出しは №.、選手名は「姓, 名」)
  ru1011: [
    '{| class="wikitable" style="text-align: center; font-size:90%"',
    "|-",
    '!style="background: #004A99; color:#ebbd00" align=right| №.',
    '!style="background: #004A99; color:#ebbd00" align=right| Игрок',
    "|-",
    '!colspan=10 style="background: #DCDCDC" align=center| Нападающие',
    "|-",
    "| 9",
    "| [[Кркич, Боян|Боян Кркич]]",
    "| {{Флаг Испании|20px}}",
    "|-",
    "| 10",
    "| [[Месси, Лионель|Лионель Месси]]",
    "| {{Флаг Аргентины|20px}}",
    "|}",
    " |бомбардир лига = {{Флаг Аргентины|20px}} [[Месси, Лионель|Лионель Месси]] (31)",
  ].join("\n"),

  // ロシア語版 "ФК «Арсенал» (Лондон) в сезоне 2007/2008" の退団者の表。
  // 最初の列 # は行番号、№ が背番号。シーズン前に退団した選手なので、このシーズンの背番号としては使わない
  ruTransfers: [
    "=== Ушли ===",
    "==== Лето ====",
    '{| class="wikitable sortable"',
    "!#",
    "!№",
    "!Поз.",
    "!Игрок",
    "|-",
    "|1",
    "|14",
    "|[[Нападающий (футбол)|Нап]]",
    "|{{Флаг Франции (1976—2020)}} [[Анри, Тьерри|Тьерри Анри]]",
    "|}",
  ].join("\n"),

  // Wikidataのシーズン項目(SPARQL ?team ?enLabel ?lang ?title)の応答の形
  seasonItemsResp: {
    results: {
      bindings: [
        { team: { value: "http://www.wikidata.org/entity/Q7156" }, enLabel: { value: "2004–05 FC Barcelona season" }, lang: { value: "it" }, title: { value: "Futbol Club Barcelona 2004-2005" } },
        { team: { value: "http://www.wikidata.org/entity/Q7156" }, enLabel: { value: "2004–05 FC Barcelona season" }, lang: { value: "nl" }, title: { value: "FC Barcelona in het seizoen 2004/05" } },
        { team: { value: "http://www.wikidata.org/entity/Q7156" }, enLabel: { value: "2005–06 FC Barcelona season" }, lang: { value: "fr" }, title: { value: "Saison 2005-2006 du FC Barcelone" } },
        { team: { value: "http://www.wikidata.org/entity/Q7156" }, lang: { value: "es" }, title: { value: "Anexo:Temporada 2010-11 del Fútbol Club Barcelona" } },
        { team: { value: "http://www.wikidata.org/entity/Q7156" }, enLabel: { value: "1999–2000 FC Barcelona season" }, lang: { value: "it" }, title: { value: "Futbol Club Barcelona 1999-2000" } },
      ],
    },
  },

  // action=query&prop=revisions|langlinks の応答の形
  revisionsResp: {
    batchcomplete: true,
    query: {
      pages: [
        {
          pageid: 1,
          ns: 0,
          title: "2010 FIFA World Cup squads",
          revisions: [{ slots: { main: { contentmodel: "wikitext", contentformat: "text/x-wiki", content: "(wc2010)" } } }],
          langlinks: [{ lang: "ja", title: "2010 FIFAワールドカップ参加チーム" }],
        },
        { ns: 0, title: "Does not exist", missing: true },
      ],
    },
  },
};
