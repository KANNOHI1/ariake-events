# ariake-events ロードマップ

**ゴール**: 有明エリアのイベント情報と混雑度を可視化するWEBサイトをリリースする
**対象ユーザー**: イベント参加者（心構え）・周辺居住者（覚悟）
**確定日**: 2026-03-18

---

## フェーズ構成

### Phase 1 ✅ スクレイパー基盤（完了 2026-03-17）
5施設173イベント、44テスト、GitHub Actions日次cron稼働中

**成果物:**
- `packages/scraper/` — 5施設スクレイパー（Playwright + Cheerio）
- `packages/web/public/events.json` — 日次自動更新
- `.github/workflows/scrape.yml` — 日次cron + GitHub Actions Summary

---

### Phase 2: カテゴリ分類拡充 ✅ 完了 (2026-03-18)

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | 有明ガーデン `data-eventlabel` 対応（kids/food/fashion等） | ✅ |
| M2 | 全施設キーワード辞書拡張（other削減） | ✅ |
| M3 | テスト更新・CI確認 | ✅ |

**結果** (2026-03-18):
- music: 72件 (+12)
- exhibition: 47件 (+12)
- sports: 23件 (+18)
- kids: 4件（新）
- food: 4件（新）
- anime: 2件（新）
- fashion: 1件（新）
- other: 20件（73→20）

---

### Phase 3: WEB MVP ✅ 完了 (2026-03-18)

**完了基準**: GitHub Pages公開、施設・カテゴリフィルタ稼働、カレンダービュー表示

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | Next.js セットアップ + events.json 読み込み確認（ローカル） | ✅ |
| M2 | イベント一覧ページ（施設フィルタ・カテゴリフィルタ） | ✅ |
| M3 | カレンダービュー（月別イベント表示） | ✅ |
| M4 | GitHub Pages デプロイ → 公開 | ✅ |

**成果物:**
- `packages/web/` — Next.js 15 静的エクスポート + Tailwind CSS 3
- 3ビュー: 今日 / 今週 / カレンダー（月グリッド）
- 施設5 × カテゴリ8 フィルタ（URL同期・シェア可能）
- drag-to-dismiss モーダル（タッチ対応）
- テスト: 72/72 passing、URL: kannohi1.github.io/ariake-events

**技術スタック:**
- Next.js（静的エクスポート）
- Tailwind CSS（`docs/melta-ui.md` 準拠）
- GitHub Pages
- CIはscrape.ymlにビルド+デプロイステップを追加

---

### Phase 4: 混雑度可視化 ✅ 完了 (2026-03-19)

**完了基準**: congestionRisk表示、過去データ蓄積開始

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | 施設キャパシティデータ整備 + 推定ロジック設計 | ✅ 完了 (2026-03-19) |
| M2 | congestionRisk計算実装（スクレイパー側） | ✅ 完了 (2026-03-19) |
| M3 | WEBサイトに混雑度表示UI追加 | ✅ 完了 (2026-03-19) |
| M4 | 過去データ蓄積の仕組み（履歴JSON） | ✅ 完了 (2026-03-19) |

**M1-M4 成果物 (2026-03-19):**
- 設計spec: `docs/archive/specs/2026-03-19-phase4-congestion-design.md`
- `packages/scraper/src/lib/congestion.ts` — calcFacilityScore, applyCongestionRisk, getDailyScores（5施設・8カテゴリ）
- EventCard: 混雑度バッジ（空いている/やや混雑/混雑/非常に混雑）
- CalendarView: 日別カラーバー（emerald/amber/orange/rose）+ モーダル内バッジ
- `packages/web/public/history/congestion-scores.json` — 日次スコア蓄積（90日ローリング）
- テスト: 92/92 passing（web）、75/75 passing（scraper）

**Phase 4 設計メモ（ドメイン知識）:**
- 混雑インパクトは時間帯で異なる
  - 昼のイベント重複（ガーデンシアター × アリーナ等）: 有明ガーデン駐車場・フードコートに直撃
  - 夜のビッグネームライブ: 駐車場・フードコートへの影響は比較的小（終演後の離脱が主）
- 将来的に表示したい情報（Phase 4以降の候補）
  - 交通オプション: りんかい線・ゆりかもめ・BRT・バス（時刻表/混雑目安）
  - 有明ガーデン駐車場・フードコートの混雑予報
  - 混雑時の退避場所候補（エリア内のカフェ・公園等）

### Phase 5: 交通タブ ✅ 完了 (2026-03-19)

**完了基準**: 有明エリア共通の交通時刻表タブ表示、現在時刻以降の便を自動フィルタ

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | 交通タブ設計・実装（りんかい線・ゆりかもめ・都バス・BRT） | ✅ 完了 (2026-03-19) |

**M1 成果物 (2026-03-19):**
- 設計spec: `docs/archive/specs/2026-03-19-transport-tab-design.md`
- 実装plan: `docs/archive/plans/2026-03-19-transport-tab.md`
- `packages/web/src/data/timetable.ts` — 4路線・平日/土休日静的データ
- `packages/web/src/lib/timetableUtils.ts` — 平日/土休日判定・時刻フィルタ
- `packages/web/src/components/TransportView.tsx` — 横スクロールテーブル（next/dynamic ssr:false）
- `packages/web/src/components/ViewTabs.tsx` — 「交通」タブ追加
- `.github/workflows/timetable-reminder.yml` — 毎年3/1・10/1にダイヤ改正Issueを自動作成
- テスト: 107/107 passing

---

### Phase 6: UI リデザイン ✅ 完了 (2026-03-30)

**完了基準**: Stitch モックに基づく全コンポーネント刷新・GitHub Pages 反映

| # | マイルストーン | 状態 |
|---|---|---|
| M0 | プロジェクト整理・ハウスキーピング | ✅ 完了 (2026-03-29) |
| M1 | デザイン確定（design-system.md 作成） | ✅ 完了 (2026-03-29) |
| M2 | EventCard 横長カード実装 | ✅ 完了 (2026-03-29) |
| M3 | 全体レイアウト刷新（FilterBar / BottomNav / Views） | ✅ 完了 (2026-03-30) |
| M4 | 検証・デプロイ（GitHub Pages 実機確認） | ✅ 完了 (2026-03-30) |

**設計確定事項 (2026-03-29):**
- ベース: Stitch RIGHT スクリーン（モバイルファースト）
- プライマリカラー: `#ec5b13`（オレンジ）
- カード形式: 横長（左: 施設カラー×カテゴリアイコン、右: テキスト情報）
- カード全体クリック → 公式サイト（「公式サイト」リンクテキスト不要）
- デザインリファレンス: https://stitch.withgoogle.com/projects/7599240322536651962

---

### Phase 7: UX改善 ✅ 完了 (2026-03-30)

**完了基準**: 実画像表示、ビュー切替、月リスト表示

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | ビュー切替トグル（☰リスト / ⊞グリッド） | ✅ 完了 (2026-03-30) |
| M2 | 今週ビュー → 月リストビューに置換 | ✅ 完了 (2026-03-30) |
| M3 | 実画像実装（スクレイピング + 施設写真フォールバック） | ✅ 完了 (2026-03-30) |

**M1-M3 成果物 (2026-03-30):**
- FilterBar右上に ☰/⊞ トグルボタン追加、localStorage保存
- MonthView: ← YYYY年M月 → ナビゲーション付き月リスト表示
- TOYOTA ARENA / ビッグサイト: リスティングページから実画像URL抽出（imageUrlフィールド追加）
- 有明ガーデン / ガーデンシアター / 有明アリーナ: 施設建物写真にフォールバック
- Picsum Photos ランダム画像を全廃、`public/facilities/` に5施設の実写真配置
- テスト: 78/78 passing（scraper）、112/112 passing（web）

---

### Phase 8: モバイルUX強化 ✅ 完了 (2026-05-24)

**完了基準**: フィルタUI改善、グリッドビュー高視認性化、UIポリッシュ、交通ページ強化

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | FilterBar Bottom Sheet化 | ✅ 完了 (2026-04-02) |
| M2 | Masonry グリッドレイアウト | ✅ 完了 (2026-04-03) |
| M3 | UI Polish（余白・ヘッダー・セクションヘッダー） | ✅ 完了 (2026-04-03) |
| M4 | 交通ページリデザイン（ロゴ・薄グレー・w-full） | ✅ 完了 (2026-04-03) |
| M5 | 交通マップ（A案: 時刻表/マップ切替トグル） | ✅ 完了 (2026-05-24) |
| M6 | チケット購入導線（4社モーダル）+ 混雑バー削除 | ✅ 完了 (2026-05-24) |

**M1 成果物 (2026-04-02):**
- FilterSheet.tsx 新規作成（createPortal + SSR対応 + CSS transition）
- FilterBar.tsx コンパクトヘッダー化（絞り込みボタン + バッジ + アクティブラベル）
- テスト: 16スイート 123/123 PASS

**M2 成果物 (2026-04-03):**
- TodayView / MonthView: `grid grid-cols-2` → `columns-2 lg:columns-3 xl:columns-4`（CSS columns）
- EventCard: `break-inside-avoid mb-3`・grid時 `line-clamp-2` 除去
- ゼロ依存（npm追加なし）、SSR/静的エクスポート完全対応
- テスト: 16スイート 127/127 PASS

**M3 成果物 (2026-04-03):**
- HomeContent: `max-w-5xl mx-auto` でデスクトップ余白適正化
- ヘッダーバイカラー: 「有明」→ primary-500（オレンジ）、「イベント」→ slate-900
- 日付 pill バッジ: `bg-[#fff3ed] rounded-full px-3 py-1`
- TodayView セクションヘッダー: 「今日のイベント + 日付」追加
- テスト: 17スイート 127/127 PASS

**M4 成果物 (2026-04-03):**
- りんかい線・ゆりかもめ・都バス・BRT のロゴ画像追加（Wikimedia Commons / Public Domain）
- ヘッダー濃紺（slate-800/900/700）→ 薄グレー（slate-50/100/200）
- `<table>` に `w-full` 追加でコンテナ幅統一
- ヘッダー・FilterBar内コンテンツも max-w-5xl mx-auto に揃える
- テスト: 17スイート 131/131 PASS

**M5 成果物 (2026-05-24):**
- Leaflet + react-leaflet + OpenStreetMap（APIキー不要）
- `MapView.tsx` 新規: CircleMarker でバス停・駅プロット、フィルター対応
- `TransportView.tsx`: 時刻表/マップの切替トグル + RouteCard 停留所展開
- `timetable.ts` / `busStops20260401.ts`: stops[] + coords (lat/lng) 追加
- HTMLプロトタイプ 3 案比較 → A案採用（HK 選択）
- テスト: 21スイート 165/165 PASS

**M6 成果物 (2026-05-24):**
- 4社のチケット検索リンク（チケットぴあ / ローチケ / イープラス / 楽天）
- `ticketPlatforms.ts` 新規: 各社 URL ビルダー + 表示対象カテゴリ判定
- `TicketModal.tsx` 新規: バックドロップ blur + ESC/×/外側クリックで close
- `EventCard.tsx`: music/sports/anime カテゴリのみ「🎫 チケットを探す」ボタン
- カード下部の混雑度プログレスバー削除（画像右上バッジと重複していたため）
- `colorMap.ts`: 未使用となった `barColorClass` を削除
- ZAIKO は keyword URL 非対応のため除外（Vue SPA で URL params なし）
- テスト: 21スイート 179/179 PASS

---

### v2: 全面リファクタリング ✅ 完了 (2026-11-29)

**きっかけ**: 当日の公演（東京ガーデンシアター「Endless SHOCK」）がサイトに出ていなかった。
調べたところ、単発の不具合ではなく、配置・取得・検知のそれぞれに構造的な欠陥があった。

**見つかった問題と対処:**

| # | 問題 | 対処 |
|---|---|---|
| 1 | 毎日の取得結果がコミットされるだけで配置されず、公開サイトのデータが 2026-06-03 で止まっていた | 取得と配置を1つのワークフローにまとめた（`scrape.yml`） |
| 2 | 東京ガーデンシアター: 公式の一覧は開催が始まった公演を外すため、当日・開催中の公演が消えていた。複数日公演の2日目以降も欠落 | カレンダー API と詳細ページから取得。全施設共通で「開催中のイベントは一覧から消えても残す」統合処理を追加 |
| 3 | 有明ガーデン: 公式サイトの移転・改修で 0 件のまま気づかれなかった | 新サイトに対応。0件・件数不一致・急減を「取得失敗」として扱い、前回データを保持 |
| 4 | 東京ビッグサイト: ページ番号リンクが5ページ分しか出ないため、168件中50件しか取得できていなかった | 「検索結果N件」に達するまで全ページを取得し、件数を照合 |
| 5 | TOYOTA ARENA TOKYO: 過去分・設営日・PRIVATE を含む416件を取り込み、中止公演も開催扱い | 月別 URL で直接取得。設営日・非公開を除外、中止・延期を状態として保持 |
| 6 | 取得の失敗がどこにも通知されなかった | 実行を失敗（赤）にし、Issue を自動作成。サイト上にも「取得できていない」ことを表示 |
| 7 | Web のテストが UTC 環境で失敗（CI では一度も実行されていなかった） | 日付処理を日本時間の暦日文字列に統一。CI で全テストを実行 |

**成果物:**
- `packages/shared` 新設 — スクレイパーと Web が共有するスキーマ・日付処理
- `packages/scraper` 作り直し — Playwright を廃止し HTTP 取得に統一（実行 約1分）
- `packages/web` 作り直し — 新スキーマ対応、日ごとの混雑予想カード、月の予定表、時刻表示
- 混雑度モデルの作り直し — 想定来場者数（人数）ベース、ビッグサイトは使用ホール単位
- `.github/workflows/` — `ci.yml`（テスト・プレビュー・本番配置）、`scrape.yml`（取得・配置・障害通知）
- テスト: shared 48 / scraper 256 / web 210（UTC・JST など4つのタイムゾーンで確認）
- 独立レビュー2本（スクレイパー/CI、Web）の指摘を反映（削除の猶予、中止公演の ID 維持、モーダルのスクロール止め、URL の不正値など）
- 設計: `docs/ARCHITECTURE.md`、運用: `docs/OPERATIONS.md`

---

### Phase 10〜14: マネタイズフェーズ ⏸ 保留 (2026-11-29 HK判断)

> 2026-11-29: 「マネタイズの件は忘れていい」（HK）。以下は当時の計画の記録として残す。
> Phase 13（混雑度チューニング）のうちモデル自体は v2 で作り直した。実測との突き合わせは未着手。

**戦略の転換 (2026-05-25)**: 機能拡張だけではゴールに達しない。HK の最終ゴール「**誰かの役に立つと言える状態**」の最も嘘がつけない指標 = **収益が発生している** に再設定。フェーズを集客→計測→換金→品質向上の順に並べ替える。

**ファネル全体像**:

```
X 自動告知 → サイト流入 → 計測 → アフィリエイトクリック → 収益
                              ↑                     ↑
                  (混雑度チューニングで滞在向上)   (マップで差別化)
```

---

### Phase 10: アクセス計測導入 ⏸ 保留

**完了基準**: GA4 (or Vercel Analytics) 導入、チケットボタンCTR・流入経路・滞在時間が計測可能な状態

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | 計測ツール選定 (GA4 / Vercel Analytics / Plausible) | 未着手 |
| M2 | サイトに計測タグ埋め込み + イベント発火 (チケットボタンクリック等) | 未着手 |
| M3 | ダッシュボード初期構築 (流入・滞在・CTR の3指標を見える化) | 未着手 |

**なぜ最優先**: マネタイズ施策 (アフィリエイト/X告知) の効果測定は計測なしには不可能。先に入れないと後続フェーズの意思決定が「勘」になる。

---

### Phase 11: X自動告知ボット ⏸ 保留

**完了基準**: 新規 X アカウントから検出→1週間前→前日→当日の4段階で自動投稿、引用RTスレッド化、Free tier 枠内運用

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | 新規X アカウント `@ariake_events` (or 別名) 作成 + Developer Portal で Free tier API キー発行 | HK本人作業 |
| M2 | `packages/x-poster/` 雛形実装 (Mock client) + テスト | 未着手 |
| M3 | テンプレ4種 (detected / 1week / 1day / 0day) + 投稿状態管理 (posted_tweets.json) | 未着手 |
| M4 | Live client 接続 + GitHub Actions 統合 (scrape.yml 後段に追加) | 未着手 |
| M5 | 初回数日間のドライラン → 本番運用切替 | 未着手 |

**MLB プロジェクト流用**: `src/mlb_analysis/posters/twitter_client.py` の Protocol/Mock/Live パターンを TypeScript で踏襲。npm パッケージは `twitter-api-v2` を使用 (引用RT対応)。

**API コスト**: $0/月 (Free tier の 1,500投稿/月で十分。推定使用量 120〜320投稿/月)。

**詳細設計**: `docs/X_POSTER_DESIGN.md`
**HK 本人作業手順**: `docs/X_API_SETUP_GUIDE.md`

---

### Phase 12: アフィリエイト統合 ⏸ 保留

**完了基準**: 既存チケットボタンに UTM パラメータ + アフィリエイト ID を付与、クリック→収益の経路確立

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | アフィリエイトプログラム加入申請 (バリューコマース等経由でぴあ/e+/ローチケ) | HK本人作業 |
| M2 | 審査通過後、各社アフィID 受領 | HK本人作業 |
| M3 | `ticketPlatforms.ts` の URL ビルダーに UTM + アフィID 注入 | 未着手 |
| M4 | Phase 10 の計測ツールでクリック→アフィ遷移の経路を追跡 | 未着手 |

**注**: 審査期間が読めない (1日〜数週間)。M1 を Phase 11 と並行で着手すれば待ち時間を最小化できる。

---

### Phase 13: 混雑度チューニング ⏸ 保留

**完了基準**: 現行の混雑度スコアと Google Maps Popular Times 実測値の相関 r > 0.7

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | 検証データ収集 (Google Maps Popular Times を週次サンプリング) | 未着手 |
| M2 | サイトスコア vs 実測の相関分析 | 未着手 |
| M3 | アルゴリズム修正 (CATEGORY_MULTIPLIER / capacity / dayTypeBonus の係数調整) | 未着手 |
| M4 | 検証 → 本番反映 | 未着手 |

**位置づけ**: 数字の信頼性が上がる → 滞在時間・再訪率上昇 → 広告/アフィ単価上昇。Phase 10 (計測) があるため効果測定が可能になる。

---

### Phase 14: 混雑度マップ可視化 ⏸ 保留

**完了基準**: 有明エリアのヒートマップで日別混雑予測を可視化、Google Maps にない独自表現

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | UI 設計 (HTML プロトタイプ複数案 → HK 選択) | 未着手 |
| M2 | Leaflet ベース実装 (既存 MapView 拡張) | 未着手 |
| M3 | SEO/SNS 拡散用の OG 画像自動生成 (日別) | 未着手 |

**差別化価値**: Google Maps Popular Times は施設単位・過去パターンのみ。本機能は「未来予測 × エリア統合」を視覚化する。

---

### Phase 9: チケット導線 直行リンク化 (B案) 🗓 候補・未着手

**動機**: A案 (Phase 8 M6) で検索URLフォールバックを実装したが、実検証でヒット率が低いことが判明（販売前・プラットフォーム独占の影響）。施設詳細ページから販売元URLを直接スクレイプして直行リンク化する。

| # | マイルストーン | 状態 |
|---|---|---|
| M1 | 各施設詳細ページの販売元リンク確認スパイク（GO/NO-GO 判定） | 未着手 |
| M2 | EventItem に ticketLinks フィールド追加 | 未着手 |
| M3 | スクレイパー拡張（施設ごとに段階的に） | 未着手 |
| M4 | TicketModal 改修（直行 + フォールバック） | 未着手 |
| M5 | テスト + コミット + 再 scrape | 未着手 |

**前提条件**: M1 スパイクで各施設詳細ページに販売元リンクが実在するか確認が必須。フィクスチャ確認では 0 ヒットだった。

**詳細プラン**: `~/.claude/plans/ok-b-foamy-cookie.md` および `memory/project_phase9_ticket_b_scraper.md`

---

## 設計上の確定判断

| 決定事項 | 内容 | 理由 |
|---|---|---|
| Webホスティング | Cloudflare Pages（Next.js静的エクスポート）※2026-06-03 に GitHub Pages から移行 | 商用利用可・無料・URL に個人名が入らない |
| MVPスコープ | 混雑度なしでリリース | 推定ロジック設計が重く、待つとリリースが遠のく |
| カテゴリ拡充タイミング | Phase 3（Web）の前に実施 | フィルタUIの初日品質に直結 |
| カレンダービュー | Phase 3に必須 | ユーザー確定事項 |
| Google検索による分類 | 採用しない | 実装コスト高、Otherでも十分 |
| 取得方式（v2） | HTTP 取得のみ。ブラウザ自動操作は使わない | 5施設とも HTML か URL パラメータで取得できる。速く、壊れにくい |
| データの上書き（v2） | 取得結果で丸ごと上書きしない。前回データと統合する | 公式サイトが開催中の公演を一覧から外すため |
| 取得失敗の扱い（v2） | 黙って続行しない。前回データを残し、実行を失敗にして通知する | 0件のまま数週間気づかなかった反省 |

---

## Skills活用マップ

| Phase | 主要Skills |
|---|---|
| Phase 2 | `writing-plans` → `subagent-driven-development` |
| Phase 3 M1-2 | `brainstorming` → `writing-plans` → `frontend-design` → `subagent-driven-development` |
| Phase 3 M3 | `data-visualization` → `frontend-design` |
| Phase 3 M4 | `finishing-a-development-branch` → `ship` |
| Phase 4 M1 | `brainstorming` → `writing-plans` |
| Phase 4 M2-3 | `subagent-driven-development` / `dispatching-parallel-agents` |
