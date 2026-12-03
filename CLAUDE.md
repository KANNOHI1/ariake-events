# CLAUDE.md — ariake-events

有明エリア5施設のイベント情報を自動収集し、混雑予想を付けて Web サイトに公開するプロジェクト。

---

## プロジェクト概要

- **目的**: 有明エリアのイベント情報と混雑度を可視化する
- **対象施設**: 有明ガーデン、東京ガーデンシアター、有明アリーナ、TOYOTA ARENA TOKYO、東京ビッグサイト
- **実行**: GitHub Actions が1日2回、取得 → コミット → 配置（予約は日本時間 06:07 / 14:07。実際の開始は数時間〜半日遅れる）
- **出力**: `packages/web/public/data/events.json`（スキーマは `packages/shared/src/schema.ts`）と、
  バス時刻表 `packages/web/src/data/bus.json`（都バスの公式オープンデータから作る。スキーマは `packages/shared/src/bus.ts`）
- **公開URL**: https://ariake-events.pages.dev/ （Cloudflare Pages）

## 技術スタック

- TypeScript + Node.js 22（tsx 直接実行、ビルド不要）
- スクレイパー: Node.js 標準の `fetch` + Cheerio（HTML 解析）。**ブラウザ自動操作は使わない**
- Web: Next.js 15（静的書き出し）+ Tailwind CSS 3
- Vitest（テスト）
- pnpm モノレポ（`packages/shared`, `packages/scraper`, `packages/web`）
- GitHub Actions + Cloudflare Pages

## アーキテクチャ

詳細は `docs/ARCHITECTURE.md`。要点だけ:

- `packages/shared` が `events.json` の型・検証（`parseDataset`）と日付処理を持ち、スクレイパーと Web の両方が使う
- 施設ごとのパーサーは純粋関数（HTML → 下書き）。HTTP 取得は注入するので、テストでは `test/fixtures/` の写しを使う
- 取得結果は丸ごと上書きせず、前回の `events.json` と統合する（開催中のイベントは公式の一覧から消えても残す）
- 施設単位で成否を判定する。0件・公式サイトの件数表示との不一致・急減は「取得失敗」とし、その施設は前回データを残す
- 終了コード: 0 = 全施設正常 / 2 = 更新したが失敗・警告あり / 1 = 更新できず

## コマンド

```bash
pnpm test             # 全パッケージのテスト
pnpm typecheck        # 全パッケージの型チェック
pnpm scrape           # 取得して events.json とバス時刻表（bus.json）を更新
pnpm scrape:check     # 取得結果を表示するだけ（ファイルは書き換えない）
pnpm dev              # Web 開発サーバー
pnpm build            # Web ビルド

pnpm --filter scraper test              # スクレイパーだけテスト
pnpm --filter web test                  # Web だけテスト
pnpm --filter scraper capture-fixtures  # フィクスチャの撮り直し（テストの期待値も直すこと）
```

## 実装ルール

- 5ファイル超の変更や独立タスクが複数ある場合、GPT-Codexを呼び出すSkills（subagent-driven-development, dispatching-parallel-agents等）を常に意識し、積極的に活用すること
- **日付は日本時間の暦日文字列（`"YYYY-MM-DD"`）で扱う。** `Date` のローカル時刻（`getHours()` / `getDay()` / timeZone 指定なしの `toLocaleDateString()`）は使わない。`@ariake/shared` の `tokyoDateOf` / `tokyoTimeOf` / `weekdayOf` / `addDays` を使う（CI は UTC、利用者は JST で動く）
- **`events.json` の形を変えるときは `packages/shared/src/schema.ts` を直す。** スクレイパーと Web に型を別々に書かない
- **取得の失敗を黙って通さない。** 「公式サイトの件数表示と照合する」「読めなかった項目は警告にする」を新しいパーサーでも守る
- **セレクタに Tailwind のユーティリティクラスを使わない。** 構造や文言（日付表記など）を手がかりにする
- 公式サイトの「一覧」が全件とは限らない（開催中の公演を外す、ページ番号リンクが一部しか出ない等）。別の経路で件数を確かめる
- 推計値（来場者数・混雑度）には、画面上で「想定」「予想」と明記する
- **出どころを確かめていないデータを画面に出さない。** 手入力のデータ（`packages/web/src/data/access.ts`）には、出典の URL と確認日を持たせる。サンプル値・推測値（時刻・座標・徒歩分数）を置かない
- **時刻表のように変わるデータは、手で写さず、公式のデータから自動で作る。** `bus.json` は手で編集しない。どの日にどのダイヤかは公式の運行カレンダーで決める。公式カレンダーに載っていない日だけ推定し、推定であること・公式と曜日が食い違うことは画面に出す
- **GitHub Actions から Issue を作る処理は `.github/scripts/issues.cjs` に置き、単体テストする。** ジョブには必要な権限（`issues: write`）を明記する

## ⚠️ フェーズ・マイルストーン完了時チェックリスト（必須）

マイルストーン完了を宣言する前に、以下を **必ず** 実施してコミットすること:

- [ ] `docs/ROADMAP.md` のステータスを `✅ 完了 (YYYY-MM-DD)` に更新
- [ ] `STATUS.md` の「現在地」「次にやること」を更新
- [ ] 2点まとめて 1 コミット + push

**過去の失敗:** ROADMAP.md の更新漏れが複数回発生。「作った/完了した」で終わりにせず、ROADMAP.md と STATUS.md が整合しているかを毎回確認すること。

## ⚠️ 新しい仕組みを追加したとき（必須）

- [ ] 実際に動作するか検証した（作っただけで終わらない）
- [ ] `CLAUDE.md` のセッション開始手順に参照が必要なら追加した
- [ ] `README.md` のドキュメント一覧に追加が必要なら追加した

**過去の失敗:** Cloudflare Pages 移行時、「取得結果を push すれば配置される」と想定したまま確認せず、公開サイトのデータが約6か月止まった。配置・通知など外部に作用する仕組みは、**公開側（本番 URL）で結果を見て** 確認すること。

**過去の失敗（その2）:** 交通タブの電車・BRT の時刻表は、計画書に「サンプルデータ」と書かれた値のまま約8か月公開されていた。ダイヤ見直しの通知ワークフローは、Issue を作る権限が無く初回から失敗していた。どちらも「作った」時点で確認が止まっていた。手入力したバス時刻表も、8か月後に公式と照合すると 30 通り中 8 通りが食い違っていた（ダイヤが変わっていた）。

## セッション開始時

0. **動いている場所を確かめる** — このプロジェクトの作業は、菅野さんの PC（ローカル）で行う（2026-12-03 菅野さんの決定）。
   作業フォルダが `/home/user/...`（Linux）なら、claude.ai や iPhone のアプリから始まった**クラウドのセッション**で、PC ではない。
   その場合は、作業を始める前に菅野さんへ伝える: PC の `/save`・`/recall`・`memory/`・`claude_logs/` が使えないこと、成果は GitHub 経由でしか PC に渡らないこと。
   （2026-11-29〜12-03 の大改修は、菅野さんが気づかないままクラウドで行われた）
1. **`/recall`** を実行（`STATUS.md` の現在地・次のアクションを確認）。コマンドが無い環境では `STATUS.md` を直接読む
2. **本番が生きているか確認** — https://ariake-events.pages.dev/ のフッター「最終更新」が 30 時間以内か（予約実行は遅れて始まるので、半日前でも正常）、ラベル `scrape-alert` の Issue が開いていないか
3. **`docs/ROADMAP.md` を読む**（必要なら）
4. 作業内容を1〜2行でサマリしてから開始

## 質問と報告のしかた

- **菅野さんに決めてほしいことは、報告の文章に混ぜず、選択式の質問画面（AskUserQuestion）で聞く。** 選択肢ごとに「選ぶと何が起きるか」を書き、おすすめを先頭に置く
  （2026-12-03 菅野さんの指摘:「質問なのか、答えなきゃいけないのか、答えないとどうなるのかが、説明から分からない」）
- 報告は「終わったこと」と「菅野さんの作業が要ること」を分けて書く。返事が要らない報告は、返事が要らないと分かるように書く（上の指摘を受けた Claude の解釈）

---

## UI デザインルール

Web UI を生成・修正するときのみ参照: `docs/design/design-system.md`

---
最終更新: 2026-12-03
