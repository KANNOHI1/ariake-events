/**
 * スクレイパーの実行入口。
 *
 *   pnpm --filter scraper start    取得して events.json を更新する
 *   pnpm --filter scraper check    取得結果を表示するだけ（events.json は書き換えない）
 *
 * 終了コード:
 *   0 … 全施設を正常に取得し、events.json を更新した
 *   2 … events.json は更新したが、取得に失敗した施設または要確認の警告がある
 *   1 … events.json を更新できなかった
 *
 * 環境変数:
 *   SCRAPE_ACCEPT_DROP=1   件数の急減を正当な変化として受け入れる
 *   SCRAPE_REPORT_PATH     結果レポート（Markdown）の書き出し先
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseDataset, type Dataset } from '@ariake/shared'
import { createHttpClient } from './http'
import { runPipeline } from './pipeline'
import { formatReport } from './report'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const OUTPUT_PATH = path.resolve(PACKAGE_ROOT, '..', 'web', 'public', 'data', 'events.json')

const log = (message: string): void => console.log(`[scraper] ${message}`)

function loadPrevious(): Dataset | null {
  if (!existsSync(OUTPUT_PATH)) return null
  try {
    return parseDataset(JSON.parse(readFileSync(OUTPUT_PATH, 'utf-8')))
  } catch (error) {
    // 旧形式や壊れたファイルは引き継がない（今回の取得結果だけで作り直す）
    log(`前回の events.json は引き継ぎません: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
    return null
  }
}

async function main(): Promise<number> {
  const now = new Date()
  log(`開始 ${now.toISOString()}`)

  const report = await runPipeline({
    now,
    fetchText: createHttpClient(),
    previous: loadPrevious(),
    acceptDrop: process.env.SCRAPE_ACCEPT_DROP === '1',
    log,
  })

  if (report.dataset.events.length === 0) {
    console.error('[scraper] どの施設からもイベントを取得できず、保持しているデータもありません。events.json は更新しません。')
    return 1
  }

  if (process.argv.includes('--dry-run')) {
    log(`確認のみ: ${report.dataset.events.length} 件（events.json は書き換えていません）`)
  } else {
    mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true })
    writeFileSync(OUTPUT_PATH, `${JSON.stringify(report.dataset, null, 2)}\n`, 'utf-8')
    log(`${report.dataset.events.length} 件を書き出しました: ${OUTPUT_PATH}`)
  }

  const markdown = formatReport(report)
  console.log(`\n${markdown}`)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`, 'utf-8')
  if (process.env.SCRAPE_REPORT_PATH) writeFileSync(process.env.SCRAPE_REPORT_PATH, markdown, 'utf-8')

  return report.degraded ? 2 : 0
}

main().then(
  (code) => {
    process.exitCode = code
  },
  (error: unknown) => {
    console.error(`[scraper] 致命的なエラー: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
    process.exitCode = 1
  }
)
