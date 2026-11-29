# 運用ガイド

最終更新: 2026-11-29

---

## 1. 自動で動いているもの

| ワークフロー | いつ | 何をする |
|---|---|---|
| `scrape.yml` | 毎日 06:07 / 14:07（日本時間） | 5施設を取得 → `events.json` をコミット → 本番に配置 → 取得状況を通知 |
| `ci.yml` | プルリクエスト、main への push | 型チェック・テスト・ビルド。PR はプレビュー、main は本番に配置 |
| `timetable-reminder.yml` | 3/1・10/1 | 交通タブの時刻表を見直すための Issue を作る |

取得と配置を `scrape.yml` の1本にまとめているのは、GitHub Actions が行った push では
別のワークフローが起動しないため（「push されたら配置」に分けると配置が走らない）。

### 必要なシークレット

| 名前 | 用途 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare Pages への配置 |
| `CLOUDFLARE_ACCOUNT_ID` | 同上 |

---

## 2. 異常に気づく方法

| 何が起きたか | どこに出るか |
|---|---|
| 施設の取得に失敗した／要確認の項目がある | ① `scrape.yml` の実行が赤になる（GitHub から通知）<br>② ラベル `scrape-alert` の Issue が作られる（復旧すると自動で閉じる）<br>③ サイト上部に「○○の最新情報を取得できていません」と出る |
| 自動更新そのものが止まった | サイト上部に「情報の自動更新が止まっています」と出る（最終更新から30時間） |
| 配置に失敗した | `scrape.yml` / `ci.yml` の実行が赤になる |

取得に失敗した施設は **前回のデータを表示し続ける**（消えない）。ほかの施設は通常どおり更新される。

---

## 3. 取得に失敗したときの対応

1. Issue（または Actions の実行サマリー）で、どの施設が、どんな理由で失敗したかを見る
2. 手元で再現する

   ```bash
   pnpm scrape:check        # 全施設を取得し、結果だけ表示（events.json は書き換えない）
   ```

3. 理由ごとの対応

| 理由 | 対応 |
|---|---|
| `HTTP 5xx` / 通信に失敗 / タイムアウト | 一時的な障害のことが多い。次回の実行を待つか、Actions から `Scrape Events` を手動実行 |
| `HTTP 403` / `HTTP 404` | 公式サイトの URL 変更またはアクセス制限。ブラウザで公式サイトを開いて確認し、`packages/scraper/src/sources/` の該当ファイルの URL を直す |
| `1件も取得できなかった` / `…を読み取れない` | 公式サイトのページ構造が変わった。該当ファイルのセレクタを直す（下の「パーサーの直し方」） |
| `公式サイトの表示は N 件だが、取得できたのは M 件` | ページ送りの仕様変更など。該当ファイルの取得ループを直す |
| `これから開催のイベントが急減した` | 公式サイトを見て、本当に減っているなら Actions から `Scrape Events` を **accept_drop にチェックを入れて** 手動実行。減っていないならパーサーの不具合 |
| `開催日を読み取れない` などの警告 | 個別の項目が想定外の書き方をしている。該当ページを見てパーサーを直す |

### パーサーの直し方

1. 公式サイトをブラウザで開き、開発者ツールで構造を確認する
2. `packages/scraper/src/sources/<施設>.ts` を直す
3. フィクスチャを撮り直す場合は `pnpm --filter scraper capture-fixtures`
   （撮り直すと掲載内容が変わるので、テストの期待値も合わせて直す。URL に月や詳細ページ番号を含むものは `scripts/capture-fixtures.ts` 内で書き換える）
4. `pnpm --filter scraper test` → `pnpm scrape:check` で確認

---

## 4. 手動で実行する

- **取得して配置**: Actions → `Scrape Events` → `Run workflow`
- **コードを変えずに再配置**: Actions → `CI` → `Run workflow`（main を選ぶ）
- **手元で取得して中身を見る**: `pnpm scrape`（`packages/web/public/data/events.json` が書き換わる）→ `pnpm dev`

---

## 5. 定期的に人が見直すもの

| 対象 | 時期 | 内容 |
|---|---|---|
| 交通タブの時刻表（`packages/web/src/data/`） | 3月・10月（Issue が自動で立つ） | 各社のダイヤ改正を反映する。画面の注記「2026年4月時点」も合わせて直す |
| 混雑度の係数（`packages/scraper/src/lib/congestion.ts`） | 体感と合わないと感じたとき | 収容人数・稼働率・閾値を調整する。変更したら `docs/ARCHITECTURE.md` の表も直す |

---

## 6. 開発環境のメモ

- Node.js 22 以上、pnpm 9（`corepack enable` で揃う）
- スクレイパーは Node.js 標準の `fetch` を使う。プロキシ経由の環境では `NODE_USE_ENV_PROXY=1` を付けて実行する
- Windows で Web のテストが止まる場合に備えて、`packages/web` の `test` スクリプトは
  `scripts/vite-safe-realpath.cjs`（`net use` の呼び出しを空振りさせる）を読み込んでいる
