/**
 * バス時刻表（bus.json）の更新。
 *
 * 公式データの取得・組み立てに失敗したとき、前回のデータより大きく減っているときは、ファイルを書き換えない。
 * Web は前回のデータを表示し続け、失敗は実行結果（要確認）として人に知らせる。
 * （更新が30時間を超えて止まると、Web が「自動更新が止まっています」と時刻表の上に出す）
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { BUS_DAY_KINDS, parseBusDataset, tokyoDateOf, type BusDataset, type BusDayKind } from '@ariake/shared'
import type { FetchText } from '../http'
import { withTimeout } from '../lib/timeout'
import { BUS_STOP_NAMES, buildBusDataset, fetchBusRawData } from './odpt'

/** 取得にかけてよい時間 */
const BUS_TIMEOUT_MS = 3 * 60 * 1000
const MAX_LISTED_PROBLEMS = 5

const DAY_KIND_LABEL: Record<BusDayKind, string> = { weekday: '平日', saturday: '土曜', holiday: '休日' }

export interface BusUpdateOptions {
  outputPath: string
  now: Date
  fetchText: FetchText
  /** true なら結果を返すだけで、ファイルは書き換えない */
  dryRun?: boolean
  /** true なら、前回より方面や便が大きく減っていても、正しい変化として受け入れる */
  acceptDrop?: boolean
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

/** 「停留所 系統 行き先行（平日）」→ そのダイヤの便数 */
function departuresByKind(dataset: BusDataset): Map<string, number> {
  const counts = new Map<string, number>()
  for (const stop of dataset.stops) {
    for (const route of stop.routes) {
      for (const direction of route.directions) {
        for (const kind of BUS_DAY_KINDS) {
          const schedule = direction.schedules.find((entry) => entry.kinds.includes(kind))
          if (schedule) counts.set(`${stop.name} ${route.name} ${direction.destination}行（${DAY_KIND_LABEL[kind]}）`, schedule.departures.length)
        }
      }
    }
  }
  return counts
}

/**
 * 前回のデータと比べて、大きく減ったところを挙げる（平日・土曜・休日のダイヤごと）。
 * - 前回あったダイヤが無くなった（方面・系統・停留所ごと消えた場合を含む）
 * - 便が半分未満に減った
 * 公式データの一部が欠けた応答を、正しい変化と区別できないので、人が確かめるまで採用しない。
 */
export function findBusDrops(previous: BusDataset, next: BusDataset): string[] {
  const after = departuresByKind(next)
  const drops: string[] = []
  for (const [name, before] of departuresByKind(previous)) {
    const now = after.get(name)
    if (now === undefined) drops.push(`${name}が無くなった`)
    else if (now * 2 < before) drops.push(`${name}が ${before} 便から ${now} 便に減った`)
  }
  return drops
}

const listUpTo = (items: string[], limit: number): string =>
  `${items.slice(0, limit).join(' / ')}${items.length > limit ? ` ほか ${items.length - limit} 件` : ''}`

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

  if (built.dataset === null) return failed(listUpTo(built.problems, MAX_LISTED_PROBLEMS))

  const dataset = built.dataset
  if (previous !== null && !options.acceptDrop) {
    const drops = findBusDrops(previous, dataset)
    if (drops.length > 0) {
      return failed(
        `前回のデータより大きく減っている（${listUpTo(drops, MAX_LISTED_PROBLEMS)}）。ダイヤ改正などの正しい変化なら、accept_drop を付けて再実行する。`
      )
    }
  }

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
