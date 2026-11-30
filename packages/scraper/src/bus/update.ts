/**
 * バス時刻表（bus.json）の更新。
 *
 * 公式データの取得・組み立てに失敗したときは、ファイルを書き換えない。
 * Web は前回のデータを表示し続け、失敗は実行結果（要確認）として人に知らせる。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseBusDataset, tokyoDateOf, type BusDataset } from '@ariake/shared'
import type { FetchText } from '../http'
import { withTimeout } from '../lib/timeout'
import { BUS_STOP_NAMES, buildBusDataset, fetchBusRawData } from './odpt'

/** 取得にかけてよい時間 */
const BUS_TIMEOUT_MS = 3 * 60 * 1000
const MAX_LISTED_PROBLEMS = 5

export interface BusUpdateOptions {
  outputPath: string
  now: Date
  fetchText: FetchText
  /** true なら結果を返すだけで、ファイルは書き換えない */
  dryRun?: boolean
  stopNames?: readonly string[]
  timeoutMs?: number
  log?: (message: string) => void
}

export interface BusUpdateResult {
  ok: boolean
  /** 実行結果のレポートに出す1行 */
  summary: string
  /** 人が確認すべき点（失敗の理由・警告）。あれば、実行は「要確認」になる */
  notes: string[]
}

function readPrevious(outputPath: string): BusDataset | null {
  if (!existsSync(outputPath)) return null
  try {
    return parseBusDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))
  } catch {
    return null
  }
}

const countDepartures = (dataset: BusDataset): number =>
  dataset.stops.reduce(
    (total, stop) =>
      total +
      stop.routes.reduce(
        (sum, route) => sum + route.directions.reduce((n, direction) => n + direction.schedules.reduce((m, schedule) => m + schedule.departures.length, 0), 0),
        0
      ),
    0
  )

export async function updateBusTimetable(options: BusUpdateOptions): Promise<BusUpdateResult> {
  const log = options.log ?? (() => {})
  const previous = readPrevious(options.outputPath)
  const keeping =
    previous === null
      ? '表示できるバス時刻表がありません。'
      : `前回のデータ（公式データ ${tokyoDateOf(new Date(previous.sourceUpdatedAt))} 更新分）を表示し続けます。`

  const failed = (reason: string): BusUpdateResult => {
    log(`バス時刻表を更新できません: ${reason}`)
    return {
      ok: false,
      summary: `バス時刻表: ❌ 更新できませんでした（${keeping}）`,
      notes: [`バス時刻表を更新できませんでした: ${reason} ${keeping}`],
    }
  }

  let built
  try {
    const raw = await withTimeout(fetchBusRawData(options.fetchText, options.stopNames ?? BUS_STOP_NAMES), options.timeoutMs ?? BUS_TIMEOUT_MS, 'バス時刻表')
    built = buildBusDataset(raw, options.now, options.stopNames ?? BUS_STOP_NAMES)
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error))
  }

  if (built.dataset === null) {
    const listed = built.problems.slice(0, MAX_LISTED_PROBLEMS).join(' / ')
    const more = built.problems.length > MAX_LISTED_PROBLEMS ? ` ほか ${built.problems.length - MAX_LISTED_PROBLEMS} 件` : ''
    return failed(`${listed}${more}`)
  }

  const dataset = built.dataset
  const routes = dataset.stops.reduce((total, stop) => total + stop.routes.length, 0)
  const detail = `公式データ ${tokyoDateOf(new Date(dataset.sourceUpdatedAt))} 更新分、${dataset.stops.length} 停留所・のべ ${routes} 系統・${countDepartures(dataset)} 便`
  if (options.dryRun) {
    log(`バス時刻表（確認のみ）: ${detail}`)
  } else {
    mkdirSync(path.dirname(options.outputPath), { recursive: true })
    // 1便1行で書き出す（数千行になるが、ダイヤ改正の差分をそのまま読める）
    writeFileSync(options.outputPath, `${JSON.stringify(dataset, null, 1)}\n`, 'utf-8')
    log(`バス時刻表を書き出しました: ${options.outputPath}（${detail}）`)
  }

  return {
    ok: true,
    summary: `バス時刻表: ${built.warnings.length > 0 ? '⚠️ 要確認' : '✅ 正常'}（${detail}）`,
    notes: built.warnings.map((warning) => `バス時刻表: ${warning}`),
  }
}
