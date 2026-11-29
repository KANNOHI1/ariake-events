/**
 * events.json のスキーマ（スクレイパーが書き、Web が読む唯一の契約）。
 *
 * スクレイパーは書き出す前に、Web は読み込んだ直後に parseDataset() を通す。
 * 形が合わないデータは、どちらの側でも黙って通さない。
 */
import { isISODate, type ISODate } from './date'

export const SCHEMA_VERSION = 2

// ---- 施設 ---------------------------------------------------------------

export const FACILITIES = [
  {
    id: 'ariake-garden',
    name: '有明ガーデン',
    shortName: '有明ガーデン',
    officialUrl: 'https://ariake.shopping-sumitomo-rd.com/event/',
  },
  {
    id: 'tokyo-garden-theater',
    name: '東京ガーデンシアター',
    shortName: 'ガーデンシアター',
    officialUrl: 'https://www.shopping-sumitomo-rd.com/tokyo_garden_theater/schedule/',
  },
  {
    id: 'ariake-arena',
    name: '有明アリーナ',
    shortName: '有明アリーナ',
    officialUrl: 'https://ariake-arena.tokyo/event/',
  },
  {
    id: 'toyota-arena-tokyo',
    name: 'TOYOTA ARENA TOKYO',
    shortName: 'TOYOTA ARENA',
    officialUrl: 'https://www.toyota-arena-tokyo.jp/events/',
  },
  {
    id: 'tokyo-big-sight',
    name: '東京ビッグサイト',
    shortName: 'ビッグサイト',
    officialUrl: 'https://www.bigsight.jp/visitor/event/',
  },
] as const

export type FacilityId = (typeof FACILITIES)[number]['id']
export type Facility = (typeof FACILITIES)[number]

export const FACILITY_IDS: readonly FacilityId[] = FACILITIES.map((f) => f.id)

const FACILITY_BY_ID = new Map<string, Facility>(FACILITIES.map((f) => [f.id, f]))

export function isFacilityId(value: unknown): value is FacilityId {
  return typeof value === 'string' && FACILITY_BY_ID.has(value)
}

export function getFacility(id: FacilityId): Facility {
  const facility = FACILITY_BY_ID.get(id)
  if (!facility) throw new Error(`Unknown facility: ${id}`)
  return facility
}

// ---- カテゴリ -----------------------------------------------------------

export const CATEGORIES = [
  { id: 'live', label: 'ライブ・公演' },
  { id: 'sports', label: 'スポーツ' },
  { id: 'expo', label: '展示会' },
  { id: 'fair', label: '一般イベント' },
  { id: 'kids', label: 'キッズ・体験' },
  { id: 'shop', label: 'グルメ・ショップ' },
  { id: 'other', label: 'その他' },
] as const

export type CategoryId = (typeof CATEGORIES)[number]['id']

export const CATEGORY_IDS: readonly CategoryId[] = CATEGORIES.map((c) => c.id)

const CATEGORY_LABELS = new Map<string, string>(CATEGORIES.map((c) => [c.id, c.label]))

export function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === 'string' && CATEGORY_LABELS.has(value)
}

export function getCategoryLabel(id: CategoryId): string {
  return CATEGORY_LABELS.get(id) ?? id
}

// ---- 混雑度 -------------------------------------------------------------

export type CongestionLevel = 0 | 1 | 2 | 3

export const CONGESTION_LABELS: Record<CongestionLevel, string> = {
  0: '空いている',
  1: 'やや混雑',
  2: '混雑',
  3: '非常に混雑',
}

// ---- イベント -----------------------------------------------------------

/** 両端を含む開催期間 */
export interface Period {
  start: ISODate
  end: ISODate
}

export type EventStatus = 'scheduled' | 'cancelled' | 'postponed'

/** 東京ビッグサイトの「入場区分」 */
export type Audience = 'general' | 'business' | 'mixed' | 'closed'

export interface EventRecord {
  /** 施設ID + 公式サイト上の識別子。日をまたいで安定している。 */
  id: string
  facility: FacilityId
  /** 公演・イベント名 */
  title: string
  /** 出演者・アーティスト（公式サイトに別欄がある場合のみ） */
  performers: string | null
  category: CategoryId
  status: EventStatus
  /** 開催期間。昇順・重複なし。飛び石開催は複数要素になる。 */
  periods: Period[]
  /** 日付ごとの公式時刻表記（例: "開場 16:00 / 開演 17:00"）。分かる日だけ入る。 */
  times: Record<ISODate, string>
  /** 全日共通の時刻表記（例: "10:00-17:00"）。 */
  timeNote: string | null
  /** 施設内の会場（例: "西1-4ホール"） */
  venue: string | null
  audience: Audience | null
  description: string | null
  imageUrl: string | null
  /** 公式の案内ページ */
  url: string
  /** 開催1日あたりの想定来場者数（推計）。見積もれないものは null。 */
  visitors: number | null
  /** このイベントを最初に取得した日時 */
  firstSeenAt: string
}

export interface SourceStatus {
  facility: FacilityId
  /** 直近の実行でこの施設の取得に成功したか */
  ok: boolean
  /** 直近の実行時刻 */
  checkedAt: string
  /** 最後に取得に成功した時刻。一度も成功していなければ null。 */
  lastSuccessAt: string | null
  eventCount: number
  /** 失敗時の理由 */
  message: string | null
}

export interface DayStat {
  level: CongestionLevel
  /** その日の想定来場者数（全施設合計・推計） */
  visitors: number
  byFacility: Partial<Record<FacilityId, number>>
}

export interface Dataset {
  schemaVersion: typeof SCHEMA_VERSION
  generatedAt: string
  sources: SourceStatus[]
  /** 祝日（日付 → 名称） */
  holidays: Record<ISODate, string>
  /** 混雑度のある日だけ入る。無い日は「空いている」。 */
  days: Record<ISODate, DayStat>
  events: EventRecord[]
  /**
   * 直近の取得で公式サイトに見当たらなかった、これから開催のイベントの id。
   * 一時的な取得漏れで消してしまわないよう、すぐには外さず、次回も見当たらなければ外す。
   */
  pendingRemoval: string[]
}

// ---- 検証 ---------------------------------------------------------------

const STATUSES: readonly EventStatus[] = ['scheduled', 'cancelled', 'postponed']
const AUDIENCES: readonly Audience[] = ['general', 'business', 'mixed', 'closed']
const MAX_ISSUES = 20

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isNullableString = (v: unknown): v is string | null => v === null || typeof v === 'string'
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
// Date.parse は "1" のような文字列も日時として受け付けるので、形式も確かめる
const isTimestamp = (v: unknown): v is string =>
  typeof v === 'string' && ISO_TIMESTAMP.test(v) && !Number.isNaN(Date.parse(v))
const isHttpUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/\S+$/.test(v)

/** イベント1件の問題点を列挙する。問題なければ空配列。 */
export function findEventIssues(value: unknown): string[] {
  if (!isRecord(value)) return ['イベントがオブジェクトではない']
  const issues: string[] = []
  const e = value

  if (!isNonEmptyString(e.id)) issues.push('id が空')
  if (!isFacilityId(e.facility)) issues.push(`facility が不正: ${String(e.facility)}`)
  if (!isNonEmptyString(e.title)) issues.push('title が空')
  if (!isNullableString(e.performers)) issues.push('performers が不正')
  if (!isCategoryId(e.category)) issues.push(`category が不正: ${String(e.category)}`)
  if (!STATUSES.includes(e.status as EventStatus)) issues.push(`status が不正: ${String(e.status)}`)

  if (!Array.isArray(e.periods) || e.periods.length === 0) {
    issues.push('periods が空')
  } else {
    let previousEnd: string | null = null
    for (const p of e.periods) {
      if (!isRecord(p) || !isISODate(p.start) || !isISODate(p.end)) {
        issues.push(`periods に不正な日付: ${JSON.stringify(p)}`)
        break
      }
      if (p.start > p.end) issues.push(`periods の開始が終了より後: ${p.start} > ${p.end}`)
      if (previousEnd !== null && p.start <= previousEnd) issues.push('periods が昇順でない、または重なっている')
      previousEnd = p.end
    }
  }

  if (!isRecord(e.times)) {
    issues.push('times がオブジェクトではない')
  } else {
    for (const [date, text] of Object.entries(e.times)) {
      if (!isISODate(date) || !isNonEmptyString(text)) issues.push(`times に不正な項目: ${date}`)
    }
  }

  if (!isNullableString(e.timeNote)) issues.push('timeNote が不正')
  if (!isNullableString(e.venue)) issues.push('venue が不正')
  if (e.audience !== null && !AUDIENCES.includes(e.audience as Audience)) issues.push(`audience が不正: ${String(e.audience)}`)
  if (!isNullableString(e.description)) issues.push('description が不正')
  if (e.imageUrl !== null && !isHttpUrl(e.imageUrl)) issues.push(`imageUrl が不正: ${String(e.imageUrl)}`)
  if (!isHttpUrl(e.url)) issues.push(`url が不正: ${String(e.url)}`)
  if (e.visitors !== null && !(typeof e.visitors === 'number' && Number.isFinite(e.visitors) && e.visitors >= 0)) {
    issues.push(`visitors が不正: ${String(e.visitors)}`)
  }
  if (!isTimestamp(e.firstSeenAt)) issues.push('firstSeenAt が不正')

  return issues
}

function findDatasetIssues(value: unknown): string[] {
  if (!isRecord(value)) return ['データがオブジェクトではない']
  const issues: string[] = []
  const d = value

  if (d.schemaVersion !== SCHEMA_VERSION) {
    issues.push(`schemaVersion が ${SCHEMA_VERSION} ではない: ${String(d.schemaVersion)}`)
    return issues
  }
  if (!isTimestamp(d.generatedAt)) issues.push('generatedAt が不正')

  if (!Array.isArray(d.sources)) {
    issues.push('sources が配列ではない')
  } else {
    for (const s of d.sources) {
      if (
        !isRecord(s) ||
        !isFacilityId(s.facility) ||
        typeof s.ok !== 'boolean' ||
        !isTimestamp(s.checkedAt) ||
        !(s.lastSuccessAt === null || isTimestamp(s.lastSuccessAt)) ||
        !(typeof s.eventCount === 'number' && Number.isInteger(s.eventCount) && s.eventCount >= 0) ||
        !isNullableString(s.message)
      ) {
        issues.push(`sources に不正な項目: ${JSON.stringify(s)}`)
      }
    }
    const facilities = (d.sources as Array<{ facility?: unknown }>).map((s) => s?.facility)
    for (const id of FACILITY_IDS) {
      const count = facilities.filter((facility) => facility === id).length
      if (count === 0) issues.push(`sources に ${id} が無い`)
      if (count > 1) issues.push(`sources に ${id} が重複している`)
    }
  }

  if (!isRecord(d.holidays)) {
    issues.push('holidays がオブジェクトではない')
  } else {
    for (const [date, name] of Object.entries(d.holidays)) {
      if (!isISODate(date) || !isNonEmptyString(name)) issues.push(`holidays に不正な項目: ${date}`)
    }
  }

  if (!isRecord(d.days)) {
    issues.push('days がオブジェクトではない')
  } else {
    for (const [date, stat] of Object.entries(d.days)) {
      const ok =
        isISODate(date) &&
        isRecord(stat) &&
        [0, 1, 2, 3].includes(stat.level as number) &&
        typeof stat.visitors === 'number' &&
        stat.visitors >= 0 &&
        isRecord(stat.byFacility) &&
        Object.entries(stat.byFacility).every(([id, n]) => isFacilityId(id) && typeof n === 'number' && n >= 0)
      if (!ok) issues.push(`days に不正な項目: ${date}`)
    }
  }

  const ids = new Set<string>()
  if (!Array.isArray(d.events)) {
    issues.push('events が配列ではない')
  } else {
    for (const event of d.events) {
      const eventIssues = findEventIssues(event)
      const label = isRecord(event) && typeof event.id === 'string' ? event.id : '(id不明)'
      for (const issue of eventIssues) issues.push(`events[${label}]: ${issue}`)
      if (isRecord(event) && typeof event.id === 'string') {
        if (ids.has(event.id)) issues.push(`events の id が重複: ${event.id}`)
        ids.add(event.id)
      }
      if (issues.length > MAX_ISSUES) break
    }
  }

  if (!Array.isArray(d.pendingRemoval)) {
    issues.push('pendingRemoval が配列ではない')
  } else {
    for (const id of d.pendingRemoval) {
      if (typeof id !== 'string' || !ids.has(id)) issues.push(`pendingRemoval に events に無い id: ${String(id)}`)
    }
  }

  return issues
}

export class DatasetFormatError extends Error {
  readonly issues: string[]
  constructor(issues: string[]) {
    super(`events.json の形式が不正です:\n- ${issues.slice(0, MAX_ISSUES).join('\n- ')}`)
    this.name = 'DatasetFormatError'
    this.issues = issues
  }
}

/** 任意の値を Dataset として検証する。形が合わなければ DatasetFormatError を投げる。 */
export function parseDataset(value: unknown): Dataset {
  const issues = findDatasetIssues(value)
  if (issues.length > 0) throw new DatasetFormatError(issues)
  return value as Dataset
}
