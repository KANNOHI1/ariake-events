/** その日のイベントの絞り込みと並び順。 */
import {
  FACILITY_IDS,
  coversDate,
  firstDateOf,
  overlapsRange,
  type CategoryId,
  type EventRecord,
  type ISODate,
} from '@ariake/shared'
import type { Filters } from './urlState'

export function matchesFilters(event: EventRecord, filters: Filters): boolean {
  if (filters.facility !== null && event.facility !== filters.facility) return false
  if (filters.category !== null && event.category !== filters.category) return false
  return true
}

/**
 * 有明ガーデンの長期キャンペーンや販売会など、人出にほとんど影響しない催事。
 * 一覧では折りたたんで、ライブや展示会を先に見せる。
 */
export function isAmbient(event: EventRecord): boolean {
  return event.facility === 'ariake-garden' && event.visitors === null && event.status === 'scheduled'
}

/** 来場見込みがこの人数以上のイベントを「大規模」として先頭にまとめる */
const MAJOR_EVENT_VISITORS = 5_000

const CATEGORY_RANK: Record<CategoryId, number> = {
  live: 0,
  sports: 1,
  fair: 2,
  expo: 3,
  kids: 4,
  other: 5,
  shop: 6,
}

/**
 * 一覧の並び順。
 *   1. 開催予定のものが先（中止・延期は最後）
 *   2. 大規模イベント（来場見込み5,000人以上）が先
 *   3. ライブ → スポーツ → 一般イベント → 展示会 → …（同時開催の多い展示会が、ライブを下に押しやらないように）
 *   4. 来場見込みの多い順
 */
export function compareByImpact(a: EventRecord, b: EventRecord): number {
  const inactive = (event: EventRecord): number => (event.status === 'scheduled' ? 0 : 1)
  const minor = (event: EventRecord): number => ((event.visitors ?? 0) >= MAJOR_EVENT_VISITORS ? 0 : 1)
  return (
    inactive(a) - inactive(b) ||
    minor(a) - minor(b) ||
    CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category] ||
    (b.visitors ?? -1) - (a.visitors ?? -1) ||
    FACILITY_IDS.indexOf(a.facility) - FACILITY_IDS.indexOf(b.facility) ||
    a.title.localeCompare(b.title, 'ja') ||
    a.id.localeCompare(b.id)
  )
}

export interface DayEvents {
  /** ライブ・スポーツ・展示会など主要なイベント（compareByImpact の順） */
  main: EventRecord[]
  /** 折りたたんで見せる催事 */
  ambient: EventRecord[]
}

/** その日に開催されているイベントを、主要なものとそれ以外に分ける。 */
export function eventsOn(events: readonly EventRecord[], date: ISODate, filters: Filters): DayEvents {
  const onDate = events.filter((event) => coversDate(event, date) && matchesFilters(event, filters)).sort(compareByImpact)
  return {
    main: onDate.filter((event) => !isAmbient(event)),
    ambient: onDate.filter(isAmbient),
  }
}

export interface AgendaDay {
  date: ISODate
  events: EventRecord[]
}

/**
 * [start, end] の予定表。各イベントは、期間内で最初に開催される日に1回だけ載せる
 * （3日間の展示会が3回並ばないように）。start より前から続いているものは start の日に載る。
 */
export function buildAgenda(events: readonly EventRecord[], start: ISODate, end: ISODate, filters: Filters): AgendaDay[] {
  const byDate = new Map<ISODate, EventRecord[]>()
  for (const event of events) {
    if (!overlapsRange(event, start, end) || !matchesFilters(event, filters)) continue
    const firstInRange = event.periods.find((period) => period.end >= start)
    if (!firstInRange) continue
    const date = firstInRange.start < start ? start : firstInRange.start
    const list = byDate.get(date) ?? []
    list.push(event)
    byDate.set(date, list)
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({
      date,
      events: [...list].sort(
        (a, b) => Number(isAmbient(a)) - Number(isAmbient(b)) || compareByImpact(a, b) || firstDateOf(a).localeCompare(firstDateOf(b))
      ),
    }))
}
