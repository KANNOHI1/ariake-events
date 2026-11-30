/**
 * スクレイパー実行の本体（入出力を引数で受け取るので、テストから呼べる）。
 *
 * イベント（events.json）に続けて、バス時刻表（bus.json）も更新する。
 *
 * 終了コード:
 *   0 … 全施設を正常に取得し、events.json とバス時刻表を更新した
 *   2 … events.json は更新したが、取得に失敗した施設・更新できなかったバス時刻表・要確認の項目がある
 *   1 … events.json を更新できなかった
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseDataset, type Dataset } from '@ariake/shared'
import { updateBusTimetable } from './bus/update'
import type { FetchText } from './http'
import { runPipeline } from './pipeline'
import { formatReport } from './report'
import type { Source } from './sources'

export interface CliOptions {
  outputPath: string
  /** バス時刻表の書き出し先。指定しなければ、バス時刻表は更新しない */
  busOutputPath?: string
  now: Date
  fetchText: FetchText
  /** true なら取得結果を表示するだけで、ファイルは書き換えない */
  dryRun?: boolean
  /** 件数の急減を正当な変化として受け入れる */
  acceptDrop?: boolean
  /** GitHub Actions の実行サマリー（GITHUB_STEP_SUMMARY）の書き出し先 */
  summaryPath?: string
  /** 結果レポート（Markdown）の書き出し先 */
  reportPath?: string
  sources?: readonly Source[]
  log?: (message: string) => void
}

interface PreviousData {
  dataset: Dataset | null
  /** ファイルはあるのに読めなかった場合の説明 */
  problem: string | null
}

export function loadPrevious(outputPath: string): PreviousData {
  if (!existsSync(outputPath)) return { dataset: null, problem: null }
  try {
    return { dataset: parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8'))), problem: null }
  } catch (error) {
    const reason = error instanceof Error ? (error.message.split('\n')[0] ?? error.message) : String(error)
    return { dataset: null, problem: reason }
  }
}

export async function runCli(options: CliOptions): Promise<0 | 1 | 2> {
  const log = options.log ?? ((message: string) => console.log(`[scraper] ${message}`))
  log(`開始 ${options.now.toISOString()}`)

  const previous = loadPrevious(options.outputPath)
  const notes: string[] = []
  if (previous.problem !== null) {
    // 前回のデータが壊れていると、終了済みイベントの履歴と件数の急減チェックを引き継げない。
    // 取得は続けるが、気づけるように要確認として扱う。
    notes.push(
      `前回の events.json を読み込めなかったため、今回の取得結果だけで作り直しました（${previous.problem}）。終了済みイベントの履歴は引き継がれていません。`
    )
    log(`前回の events.json を読み込めません: ${previous.problem}`)
  }

  const report = await runPipeline({
    now: options.now,
    fetchText: options.fetchText,
    previous: previous.dataset,
    acceptDrop: options.acceptDrop,
    sources: options.sources,
    log,
  })

  if (report.dataset.events.length === 0) {
    console.error('[scraper] どの施設からもイベントを取得できず、保持しているデータもありません。events.json は更新しません。')
    return 1
  }

  if (options.dryRun) {
    log(`確認のみ: ${report.dataset.events.length} 件（events.json は書き換えていません）`)
  } else {
    mkdirSync(path.dirname(options.outputPath), { recursive: true })
    writeFileSync(options.outputPath, `${JSON.stringify(report.dataset, null, 2)}\n`, 'utf-8')
    log(`${report.dataset.events.length} 件を書き出しました: ${options.outputPath}`)
  }

  // バス時刻表。失敗しても events.json の更新は取り消さない（前回のバス時刻表を表示し続ける）
  const extra: string[] = []
  if (options.busOutputPath) {
    const bus = await updateBusTimetable({
      outputPath: options.busOutputPath,
      now: options.now,
      fetchText: options.fetchText,
      dryRun: options.dryRun,
      acceptDrop: options.acceptDrop,
      log,
    })
    extra.push(bus.summary)
    notes.push(...bus.notes)
  }

  const markdown = formatReport(report, notes, extra)
  console.log(`\n${markdown}`)
  if (options.summaryPath) appendFileSync(options.summaryPath, `${markdown}\n`, 'utf-8')
  if (options.reportPath) writeFileSync(options.reportPath, markdown, 'utf-8')

  return report.degraded || notes.length > 0 ? 2 : 0
}
