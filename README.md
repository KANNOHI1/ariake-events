# Ariake Events

有明エリア5施設のイベントと、その日の混雑予想をまとめて見られるサイト。

**URL**: https://ariake-events.pages.dev/

---

## 対象施設

| 施設 | 公式サイト（取得元） |
|:---|:---|
| 有明ガーデン | https://ariake.shopping-sumitomo-rd.com/event/ |
| 東京ガーデンシアター | https://www.shopping-sumitomo-rd.com/tokyo_garden_theater/schedule/ |
| 有明アリーナ | https://ariake-arena.tokyo/event/ |
| TOYOTA ARENA TOKYO | https://www.toyota-arena-tokyo.jp/events/ |
| 東京ビッグサイト | https://www.bigsight.jp/visitor/event/ |

> 有明コロシアムは公式サイトに民間イベントが掲載されないため対象外。

---

## しくみ

```
各施設の公式サイト
      │  1日2回 GitHub Actions が取得（予約は日本時間 06:07 / 14:07。実際の開始は数時間遅れる）
      ▼
packages/scraper ──► packages/web/public/data/events.json ──► packages/web ──► Cloudflare Pages
   取得・検査・統合          （コミットして履歴を残す）           静的サイト
```

- `packages/shared` … スクレイパーと Web が共有するスキーマ（`events.json` の型と検証）、日付処理
- `packages/scraper` … 5施設の取得、前回データとの統合、混雑度の推計、バス時刻表の作成
- `packages/web` … Next.js（静的書き出し）+ Tailwind CSS

詳しくは [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

### データの出典

- イベント情報: 各施設の公式サイト
- 会場への行き方: 各会場の公式アクセス案内
- バス時刻表: 東京都交通局・公共交通オープンデータ協議会が、クリエイティブ・コモンズ 表示 4.0 国際（CC BY 4.0）で
  公開しているデータを、公共交通オープンデータセンターの公開 API から取得し、加工して掲載

---

## コマンド

Node.js 22 以上、pnpm 9。

```bash
pnpm install          # 依存関係のインストール

pnpm test             # 全パッケージのテスト
pnpm typecheck        # 全パッケージの型チェック

pnpm scrape           # 公式サイト・公式データから取得して events.json とバス時刻表（bus.json）を更新
pnpm scrape:check     # 取得結果を表示するだけ（ファイルは書き換えない）

pnpm dev              # Web の開発サーバー（http://localhost:3000）
pnpm build            # Web のビルド（packages/web/out に書き出し）
```

---

## ドキュメント

| 内容 | パス |
|:---|:---|
| 現在地・次にやること | [`STATUS.md`](STATUS.md) |
| 設計（データの流れ・スキーマ・混雑度モデル） | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| 運用（自動更新・障害時の対応） | [`docs/OPERATIONS.md`](docs/OPERATIONS.md) |
| UI デザインルール | [`docs/design/design-system.md`](docs/design/design-system.md) |
| ロードマップ | [`docs/ROADMAP.md`](docs/ROADMAP.md) |
| 過去の計画・仕様 | `docs/archive/` |

---

## ライセンス

[MIT](LICENSE)
