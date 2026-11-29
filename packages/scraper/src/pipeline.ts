/**
 * 取得 → 検査 → 前回データとの統合 → 混雑度の計算 → events.json の組み立て。
 *
 * 施設ごとに独立して成否を判定する。失敗した施設は前回のデータをそのまま残し、
 * 「取得できていない」ことを sources に記録する（Web がそれを利用者に表示する）。
 */
import {
  FACILITIES,
  SCHEMA_VERSION,
  addDays,
  lastDateOf,
  parseDataset,
  tokyoDateOf,
  type Dataset,
  type EventRecord,
  type FacilityId,
  type SourceStatus,
} from '@ariake/shared'
import type { FetchText } from './http'
import { computeDays } from './lib/congestion'
import { holidaysBetween } from './lib/holidays'
import { RETENTION_DAYS, mergeFacility, sortEvents } from './lib/merge'
import { SOURCES, type EventDraft, type Source } from './sources'

/** 1施設の取得にかけてよい時間 */
const SOURCE_TIMEOUT_MS = 5 * 60 * 1000
/** 混雑度と祝日を何日先まで出すか */
const HORIZON_DAYS = 400
/** これから開催のイベントが前回のこの割合を下回ったら、取得に失敗したとみなす */
const DROP_GUARD_RATIO = 0.5
const DROP_GUARD_MIN_PREVIOUS = 10

export interface FacilityOutcome {
  facility: FacilityId
  ok: boolean
  /** 失敗の理由（ok のときは null） */
  message: string | null
  /** 結果は採用したが、人が確認すべき点 */
  warnings: string[]
  fetched: number
  eventCount: number
}

export interface PipelineOptions {
  now: Date
  fetchText: FetchText
  previous: Dataset | null
  sources?: readonly Source[]
  log?: (message: string) => void
  /** 件数の急減を正当な変化として受け入れる（急減ガードを外し、見当たらないイベントを猶予なしに外す） */
  acceptDrop?: boolean
  sourceTimeoutMs?: number
}

export interface PipelineReport {
  dataset: Dataset
  outcomes: FacilityOutcome[]
  /** 失敗した施設、または確認が必要な警告がある */
  degraded: boolean
}

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: ${Math.round(ms / 1000)}秒でタイムアウト`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error))

export async function runPipeline(options: PipelineOptions): Promise<PipelineReport> {
  const { now, fetchText, previous } = options
  const sources = options.sources ?? SOURCES
  const log = options.log ?? (() => {})
  const nowIso = now.toISOString()
  const today = tokyoDateOf(now)

  const collected = await Promise.all(
    sources.map(async (source) => {
      try {
        const result = await withTimeout(
          source.collect({ fetchText, today, log }),
          options.sourceTimeoutMs ?? SOURCE_TIMEOUT_MS,
          source.facility
        )
        return { source, result, error: null }
      } catch (error) {
        return { source, result: null, error: describeError(error) }
      }
    })
  )
  const collectedByFacility = new Map(collected.map((entry) => [entry.source.facility, entry]))

  const events: EventRecord[] = []
  const outcomes: FacilityOutcome[] = []
  const statuses: SourceStatus[] = []
  const previousPending = new Set(previous?.pendingRemoval ?? [])
  const pendingRemoval: string[] = []

  for (const { id: facility } of FACILITIES) {
    const previousEvents = previous?.events.filter((event) => event.facility === facility) ?? []
    const previousStatus = previous?.sources.find((status) => status.facility === facility)
    const entry = collectedByFacility.get(facility)

    let failure: string | null = null
    let drafts: EventDraft[] = []
    const warnings: string[] = []

    if (!entry) {
      failure = 'この施設のスクレイパーが登録されていない'
    } else if (entry.error !== null) {
      failure = entry.error
    } else if (entry.result) {
      drafts = entry.result.drafts
      warnings.push(...entry.result.warnings)
      if (entry.result.problems.length > 0) {
        failure = entry.result.problems.join(' / ')
      } else if (drafts.length === 0) {
        failure = 'イベントが1件も取得できなかった（ページ構造が変わった可能性）'
      } else if (!options.acceptDrop) {
        const upcoming = (list: ReadonlyArray<{ periods: EventRecord['periods'] }>): number =>
          list.filter((event) => lastDateOf(event) >= today).length
        const before = upcoming(previousEvents)
        const after = upcoming(drafts)
        if (before >= DROP_GUARD_MIN_PREVIOUS && after < before * DROP_GUARD_RATIO) {
          failure = `これから開催のイベントが急減した（前回 ${before} 件 → 今回 ${after} 件）。正しい変化なら acceptDrop を付けて再実行する`
        }
      }
    }

    let facilityEvents: EventRecord[]
    if (failure !== null) {
      // 失敗: 前回のデータを残す（保持期限を過ぎたものだけ落とす）。削除待ちの状態もそのまま持ち越す
      const cutoff = addDays(today, -RETENTION_DAYS)
      facilityEvents = previousEvents.filter((event) => lastDateOf(event) >= cutoff)
      pendingRemoval.push(...facilityEvents.filter((event) => previousPending.has(event.id)).map((event) => event.id))
    } else {
      const merged = mergeFacility({
        previous: previousEvents,
        previousPending,
        drafts,
        now: nowIso,
        today,
        // 人が公式サイトを確かめたうえで急減を受け入れるときは、猶予なしに外す
        removeMissingNow: options.acceptDrop,
      })
      facilityEvents = merged.events
      pendingRemoval.push(...merged.pendingRemoval)
      warnings.push(...merged.rejected.map((line) => `形式が不正なため除外: ${line}`))
    }

    events.push(...facilityEvents)
    outcomes.push({
      facility,
      ok: failure === null,
      message: failure,
      warnings,
      fetched: drafts.length,
      eventCount: facilityEvents.length,
    })
    statuses.push({
      facility,
      ok: failure === null,
      checkedAt: nowIso,
      lastSuccessAt: failure === null ? nowIso : (previousStatus?.lastSuccessAt ?? null),
      eventCount: facilityEvents.length,
      message: failure,
    })
  }

  const sorted = sortEvents(events)
  const rangeStart = addDays(today, -RETENTION_DAYS)
  const rangeEnd = addDays(today, HORIZON_DAYS)

  const dataset = parseDataset({
    schemaVersion: SCHEMA_VERSION,
    generatedAt: nowIso,
    sources: statuses,
    holidays: holidaysBetween(rangeStart, rangeEnd),
    days: computeDays(sorted, rangeStart, rangeEnd),
    events: sorted,
    pendingRemoval: [...pendingRemoval].sort(),
  } satisfies Dataset)

  const degraded = outcomes.some((outcome) => !outcome.ok || outcome.warnings.length > 0)
  return { dataset, outcomes, degraded }
}
