# sebango-search(背番号ヒストリー)

サッカー選手の名前を入力すると、過去の所属チームと、そのときの背番号を表示するWebアプリです。

## 使い方

- `index.html` をブラウザで開きます(サーバーやインストールは不要です)。
- テストは `tests/index.html` をブラウザで開くと走ります(全部緑なら成功)。

## データの取得元

すべて無料で公開されているデータを、ブラウザから直接取得しています。

- [Wikidata](https://www.wikidata.org/)(CC0)
- [ウィキペディア](https://www.wikipedia.org/)の日本語版・英語版・ほかの言語版(CC BY-SA)
- [Wikimedia Commons](https://commons.wikimedia.org/)(写真。作者とライセンスを表示)

背番号が見つからないときは推測で埋めず「不明」と表示します。表示は公開データにもとづくもので、抜けや誤りがある場合があります。

## 開発者向け

仕様とルールは [CLAUDE.md](CLAUDE.md) にまとめています。
