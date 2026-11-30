/**
 * スクレイパーの実行入口。
 *
 *   pnpm --filter scraper start    取得して events.json とバス時刻表（bus.json）を更新する
 *   pnpm --filter scraper check    取得結果を表示するだけ（ファイルは書き換えない）
 *
 * 終了コードは cli.ts を参照（0 = 正常 / 2 = 更新したが要確認あり / 1 = 更新できず）。
 *
 * 環境変数:
 *   SCRAPE_ACCEPT_DROP=1   イベント件数・バス時刻表の急減を、正しい変化として受け入れる
 *   SCRAPE_REPORT_PATH     結果レポート（Markdown）の書き出し先
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runCli } from './cli'
import { createHttpClient } from './http'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT_PATH = path.resolve(PACKAGE_ROOT, '..', 'web', 'public', 'data', 'events.json')
// バス時刻表は Web のビルドに取り込む（画面を開いてから読み込むのではなく、最初から入っている）
const BUS_OUTPUT_PATH = path.resolve(PACKAGE_ROOT, '..', 'web', 'src', 'data', 'bus.json')

/**
 * 明示的に終了する。タイムアウトした施設の取得がまだ裏で続いていても、結果を書き終えた時点で
 * プロセスを終える（待ち続けるとジョブ全体が時間切れになる）。出力を流し切ってから終了する。
 */
const exit = (code: number): void => {
  process.stdout.write('', () => process.exit(code))
}

runCli({
  outputPath: OUTPUT_PATH,
  busOutputPath: BUS_OUTPUT_PATH,
  now: new Date(),
  fetchText: createHttpClient(),
  dryRun: process.argv.includes('--dry-run'),
  acceptDrop: process.env.SCRAPE_ACCEPT_DROP === '1',
  summaryPath: process.env.GITHUB_STEP_SUMMARY,
  reportPath: process.env.SCRAPE_REPORT_PATH,
}).then(exit, (error: unknown) => {
  console.error(`[scraper] 致命的なエラー: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`)
  exit(1)
})
