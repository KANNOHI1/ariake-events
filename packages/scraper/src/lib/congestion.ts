/**
 * 混雑度の推計モデル。
 *
 * 考え方:
 *   1. イベントごとに「開催1日あたりの想定来場者数」を見積もる（収容人数や使用ホール数から）
 *   2. 日ごとに全施設分を合計する
 *   3. 来場が開演前後に集中する施設（アリーナ・ホール）はそのまま、
 *      1日を通して分散する施設（展示会・商業施設）は半分に割り引いた値を「混雑負荷」とし、
 *      その大きさで4段階に分ける
 *
 * 数値はすべて推計。実測値ではない。係数を変えるときはこのファイルだけを直す。
 */
import {
  coversDate,
  eachDay,
  timeTextOn,
  totalDaysOf,
  type Audience,
  type CategoryId,
  type CongestionLevel,
  type DayStat,
  type EventRecord,
  type FacilityId,
  type ISODate,
} from '@ariake/shared'
import { parseHalls } from './halls'
import { countShows } from './text'

/** アリーナ・ホールの1公演あたり想定来場者数（収容人数 × 想定稼働率） */
const STAGE_VISITORS: Record<'ariake-arena' | 'toyota-arena-tokyo' | 'tokyo-garden-theater', Record<'live' | 'sports' | 'other', number>> = {
  // 収容 約15,000人
  'ariake-arena': { live: 13_500, sports: 9_000, other: 7_500 },
  // 収容 約10,000人
  'toyota-arena-tokyo': { live: 9_000, sports: 8_000, other: 5_000 },
  // 収容 約8,000人
  'tokyo-garden-theater': { live: 7_200, sports: 5_000, other: 4_000 },
}

/** 東京ビッグサイト: 展示ホール1つ・1日あたりの想定来場者数（入場区分別） */
const HALL_VISITORS: Record<Audience, number> = {
  general: 6_000,
  mixed: 3_500,
  business: 2_500,
  closed: 500,
}

/** ホール表記が読み取れなかった催事の想定来場者数 */
const BIG_SIGHT_FALLBACK_VISITORS = 2_000

/** 有明ガーデン（商業施設）の催事。長期のキャンペーンや販売会は集客イベントとして数えない。 */
const GARDEN_VISITORS: Partial<Record<CategoryId, number>> = { live: 1_500, sports: 500, kids: 500, other: 500 }
const GARDEN_MAX_EVENT_DAYS = 7

/** 来場の時間的な集中度。1 = 開演前後に集中、0.5 = 終日に分散。 */
const CONCENTRATION: Record<FacilityId, number> = {
  'ariake-arena': 1,
  'toyota-arena-tokyo': 1,
  'tokyo-garden-theater': 1,
  'tokyo-big-sight': 0.5,
  'ariake-garden': 0.5,
}

/**
 * 混雑負荷がこの値以上で、やや混雑 / 混雑 / 非常に混雑。
 * 目安: アリーナ1公演（1.35万）= やや混雑、アリーナ＋ホールの同日開催（2万超）= 混雑、
 *       3会場の同日開催に大型展示会が重なる（3.5万超）= 非常に混雑。
 */
export const LEVEL_THRESHOLDS = [5_000, 18_000, 35_000] as const

export function levelOf(load: number): CongestionLevel {
  if (load >= LEVEL_THRESHOLDS[2]) return 3
  if (load >= LEVEL_THRESHOLDS[1]) return 2
  if (load >= LEVEL_THRESHOLDS[0]) return 1
  return 0
}

type EstimateInput = Pick<EventRecord, 'facility' | 'category' | 'status' | 'audience' | 'venue' | 'periods'> & {
  /** 施設見学など、集客イベントではないもの */
  noCrowd?: boolean
}

/** 開催1日（1公演）あたりの想定来場者数。見積もれないもの・数えないものは null。 */
export function estimateVisitors(event: EstimateInput): number | null {
  if (event.status !== 'scheduled' || event.noCrowd) return null

  switch (event.facility) {
    case 'ariake-arena':
    case 'toyota-arena-tokyo':
    case 'tokyo-garden-theater': {
      const table = STAGE_VISITORS[event.facility]
      const kind = event.category === 'live' || event.category === 'sports' ? event.category : 'other'
      return table[kind]
    }
    case 'tokyo-big-sight': {
      const halls = parseHalls(event.venue).length
      if (halls === 0) return BIG_SIGHT_FALLBACK_VISITORS
      return halls * HALL_VISITORS[event.audience ?? 'business']
    }
    case 'ariake-garden': {
      if (totalDaysOf(event) > GARDEN_MAX_EVENT_DAYS) return null
      return GARDEN_VISITORS[event.category] ?? null
    }
  }
}

/** ある日の、施設ごとの想定来場者数 */
function facilityVisitorsOn(events: readonly EventRecord[], date: ISODate): Map<FacilityId, number> {
  const totals = new Map<FacilityId, number>()
  // 東京ビッグサイトは複数の展示会が同じホールで同時開催されるので、ホール単位で最大値を取る
  const hallVisitors = new Map<string, number>()
  let bigSightUnknownHalls = 0

  for (const event of events) {
    if (event.visitors === null || event.status !== 'scheduled' || !coversDate(event, date)) continue

    if (event.facility === 'tokyo-big-sight') {
      const halls = parseHalls(event.venue)
      if (halls.length === 0) {
        bigSightUnknownHalls = Math.max(bigSightUnknownHalls, event.visitors)
        continue
      }
      const perHall = event.visitors / halls.length
      for (const hall of halls) hallVisitors.set(hall, Math.max(hallVisitors.get(hall) ?? 0, perHall))
      continue
    }

    const isStage = event.facility !== 'ariake-garden'
    const shows = isStage ? countShows(timeTextOn(event, date)) : 1
    totals.set(event.facility, (totals.get(event.facility) ?? 0) + event.visitors * shows)
  }

  const bigSight = [...hallVisitors.values()].reduce((sum, n) => sum + n, 0) + bigSightUnknownHalls
  if (bigSight > 0) totals.set('tokyo-big-sight', bigSight)
  return totals
}

const roundTo100 = (n: number): number => Math.round(n / 100) * 100

/** 1日分の混雑度。来場見込みが無い日は null。 */
export function computeDayStat(events: readonly EventRecord[], date: ISODate): DayStat | null {
  const totals = facilityVisitorsOn(events, date)
  if (totals.size === 0) return null

  let visitors = 0
  let load = 0
  const byFacility: DayStat['byFacility'] = {}
  for (const [facility, count] of totals) {
    visitors += count
    load += count * CONCENTRATION[facility]
    byFacility[facility] = roundTo100(count)
  }
  return { level: levelOf(load), visitors: roundTo100(visitors), byFacility }
}

/** [start, end] の各日の混雑度。来場見込みが無い日はキー自体を持たない。 */
export function computeDays(events: readonly EventRecord[], start: ISODate, end: ISODate): Record<ISODate, DayStat> {
  const days: Record<ISODate, DayStat> = {}
  for (const date of eachDay(start, end)) {
    const stat = computeDayStat(events, date)
    if (stat) days[date] = stat
  }
  return days
}
