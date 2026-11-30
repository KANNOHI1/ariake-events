/**
 * バス時刻表のデータ（`packages/web/src/data/bus.json`）の形と検証。
 *
 * スクレイパーが都バスの公式オープンデータ（公共交通オープンデータセンター）から作り、Web が読む。
 * どの日にどのダイヤで走るかは、公式の運行カレンダー（日付の一覧）をそのまま持つ。
 * 祝日・年末年始・特定日のダイヤを、こちらで推測しないため。
 */
import { isISODate, type ISODate } from './date'

export const BUS_SCHEMA_VERSION = 2

/** ダイヤの種別。公式の運行カレンダーの名前（平日・土曜・休日）に対応する。 */
export const BUS_DAY_KINDS = ['weekday', 'saturday', 'holiday'] as const
export type BusDayKind = (typeof BUS_DAY_KINDS)[number]

export interface BusDeparture {
  /** 発車時刻（"HH:MM"） */
  time: string
  /** 行き先が、その方面の行き先（BusDirection.destination）と違う便にだけ入る（途中止まりなど） */
  destination: string | null
}

export interface BusSchedule {
  /**
   * このダイヤを使う曜日の種別（平日・土曜・休日）。公式の運行カレンダーの名前から付ける。
   * 土曜と休日が同じ時刻表なら、1つのダイヤが両方を持つ。特定の日だけのダイヤは空。
   * 公式の運行カレンダーに載っていない日に、曜日から代わりのダイヤを選ぶために使う。
   */
  kinds: BusDayKind[]
  /**
   * このダイヤで運行する日（公式の運行カレンダーが挙げている日。昇順）。
   * 公式が期間内の日を1日も挙げていないダイヤは空（曜日からの推定にだけ使う）。
   */
  dates: ISODate[]
  /**
   * 発車する便（時刻の昇順）。1便を1つの文字列で持つ: "HH:MM"、行き先が方面と違う便は "HH:MM 行き先"。
   * 数千便あるので、ファイルを小さく、差分を読みやすくするための形。読むときは `readBusDeparture` を使う。
   */
  departures: string[]
}

const DEPARTURE = /^(([01]\d|2[0-3]):[0-5]\d)(?: (\S.*))?$/

/** "22:24 有明一丁目" → { time: "22:24", destination: "有明一丁目" }。形が合わなければ null。 */
export function readBusDeparture(entry: string): BusDeparture | null {
  const match = DEPARTURE.exec(entry)
  return match ? { time: match[1] as string, destination: match[3] ?? null } : null
}

/** { time: "22:24", destination: "有明一丁目" } → "22:24 有明一丁目" */
export function writeBusDeparture(departure: BusDeparture): string {
  return departure.destination === null ? departure.time : `${departure.time} ${departure.destination}`
}

export interface BusDirection {
  /** その方面の行き先（大半の便が向かう停留所）。例: "門前仲町" */
  destination: string
  schedules: BusSchedule[]
}

export interface BusRoute {
  /** 系統名。例: "海01" */
  name: string
  directions: BusDirection[]
}

export interface BusStop {
  /** 停留所名 */
  name: string
  routes: BusRoute[]
}

export interface BusDataset {
  schemaVersion: typeof BUS_SCHEMA_VERSION
  /** このファイルを作った日時 */
  generatedAt: string
  /** 公式データが更新された日時 */
  sourceUpdatedAt: string
  stops: BusStop[]
}

// ---- その日のダイヤ --------------------------------------------------------

export interface BusScheduleChoice {
  /** その日のダイヤ。その種別（平日など）の時刻表が公式データに無い方面は null（その曜日には走らない） */
  schedule: BusSchedule | null
  /**
   * 公式の運行カレンダーにその日が載っていて、それで決めたか。
   * false は、カレンダーに日付が無いため曜日の種別から推定したもの
   *（データの更新が止まって古くなったとき、年末年始など公式がまだ日付を割り当てていないとき）。
   */
  certain: boolean
}

/**
 * その日に使うダイヤを選ぶ。
 * 公式の運行カレンダーにその日が載っていれば、そのダイヤ。
 * 載っていなければ、曜日の種別（`kind`）を持つダイヤで代用し、`certain: false` にする。
 */
export function busScheduleOn(direction: BusDirection, date: ISODate, kind: BusDayKind): BusScheduleChoice {
  const listed = direction.schedules.find((schedule) => schedule.dates.includes(date))
  if (listed) return { schedule: listed, certain: true }
  return { schedule: direction.schedules.find((schedule) => schedule.kinds.includes(kind)) ?? null, certain: false }
}

// ---- 検証 ---------------------------------------------------------------

const MAX_ISSUES = 20
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isTimestamp = (v: unknown): v is string => typeof v === 'string' && ISO_TIMESTAMP.test(v) && !Number.isNaN(Date.parse(v))

/** 名前の付いた配列の要素（停留所・系統・方面）に、空や重複が無いことを確かめる。 */
function checkNames(values: unknown[], key: string, where: string, issues: string[]): void {
  const seen = new Set<string>()
  for (const value of values) {
    const name = isRecord(value) ? value[key] : undefined
    if (!isNonEmptyString(name)) {
      issues.push(`${where}: ${key} が空`)
    } else if (seen.has(name)) {
      issues.push(`${where}: ${key} が重複: ${name}`)
    } else {
      seen.add(name)
    }
  }
}

function findScheduleIssues(schedule: unknown, where: string, usedDates: Set<string>, usedKinds: Set<string>): string[] {
  if (!isRecord(schedule)) return [`${where}: ダイヤがオブジェクトではない`]
  const issues: string[] = []

  const kinds: unknown[] | null = Array.isArray(schedule.kinds) ? schedule.kinds : null
  if (kinds === null) {
    issues.push(`${where}: kinds が配列ではない`)
  } else {
    for (const kind of new Set(kinds)) {
      if (typeof kind !== 'string' || !BUS_DAY_KINDS.includes(kind as BusDayKind)) {
        issues.push(`${where}: kinds が不正: ${String(kind)}`)
        continue
      }
      // 公式カレンダーに無い日は種別で代用するので、同じ種別のダイヤが2つあると選べない
      if (usedKinds.has(kind)) issues.push(`${where}: ${kind} のダイヤが複数ある`)
      usedKinds.add(kind)
    }
    if (new Set(kinds).size !== kinds.length) issues.push(`${where}: kinds に重複がある`)
  }

  if (!Array.isArray(schedule.dates)) {
    issues.push(`${where}: dates が配列ではない`)
  } else if (schedule.dates.length === 0) {
    // 運行日の無いダイヤは、曜日からの推定にだけ使う。種別も無ければ、どの日にも使われない
    if (kinds !== null && kinds.length === 0) issues.push(`${where}: dates も kinds も空（どの日にも使われないダイヤ）`)
  } else {
    let previous = ''
    for (const date of schedule.dates) {
      if (!isISODate(date)) {
        issues.push(`${where}: dates に不正な日付: ${String(date)}`)
        break
      }
      if (date <= previous) issues.push(`${where}: dates が昇順でない、または重複: ${date}`)
      // 同じ日に2つのダイヤが当てはまると、どちらを出すか決められない
      if (usedDates.has(date)) issues.push(`${where}: ${date} が複数のダイヤに入っている`)
      usedDates.add(date)
      previous = date
    }
  }

  if (!Array.isArray(schedule.departures) || schedule.departures.length === 0) {
    issues.push(`${where}: departures が空`)
  } else {
    let previous = ''
    for (const entry of schedule.departures) {
      const departure = typeof entry === 'string' ? readBusDeparture(entry) : null
      if (departure === null) {
        issues.push(`${where}: 不正な便: ${JSON.stringify(entry)}`)
        break
      }
      if (departure.time < previous) issues.push(`${where}: 発車時刻が昇順でない: ${departure.time}`)
      previous = departure.time
    }
  }
  return issues
}

function findBusDatasetIssues(value: unknown): string[] {
  if (!isRecord(value)) return ['データがオブジェクトではない']
  const issues: string[] = []
  const d = value

  if (d.schemaVersion !== BUS_SCHEMA_VERSION) return [`schemaVersion が ${BUS_SCHEMA_VERSION} ではない: ${String(d.schemaVersion)}`]
  if (!isTimestamp(d.generatedAt)) issues.push('generatedAt が不正')
  if (!isTimestamp(d.sourceUpdatedAt)) issues.push('sourceUpdatedAt が不正')

  if (!Array.isArray(d.stops) || d.stops.length === 0) return [...issues, 'stops が空']
  checkNames(d.stops, 'name', 'stops', issues)

  for (const stop of d.stops) {
    if (!isRecord(stop) || !isNonEmptyString(stop.name)) continue
    if (!Array.isArray(stop.routes) || stop.routes.length === 0) {
      issues.push(`${stop.name}: routes が空`)
      continue
    }
    checkNames(stop.routes, 'name', stop.name, issues)

    for (const route of stop.routes) {
      if (!isRecord(route) || !isNonEmptyString(route.name)) continue
      const routeLabel = `${stop.name} ${route.name}`
      if (!Array.isArray(route.directions) || route.directions.length === 0) {
        issues.push(`${routeLabel}: directions が空`)
        continue
      }
      checkNames(route.directions, 'destination', routeLabel, issues)

      for (const direction of route.directions) {
        if (!isRecord(direction) || !isNonEmptyString(direction.destination)) continue
        const directionLabel = `${routeLabel} ${direction.destination}行`
        if (!Array.isArray(direction.schedules) || direction.schedules.length === 0) {
          issues.push(`${directionLabel}: schedules が空`)
          continue
        }
        const usedDates = new Set<string>()
        const usedKinds = new Set<string>()
        for (const schedule of direction.schedules) {
          issues.push(...findScheduleIssues(schedule, directionLabel, usedDates, usedKinds))
        }
        if (issues.length > MAX_ISSUES) return issues
      }
    }
  }
  return issues
}

export class BusDatasetFormatError extends Error {
  readonly issues: string[]
  constructor(issues: string[]) {
    super(`バス時刻表のデータの形式が不正です:\n- ${issues.slice(0, MAX_ISSUES).join('\n- ')}`)
    this.name = 'BusDatasetFormatError'
    this.issues = issues
  }
}

/** 任意の値を BusDataset として検証する。形が合わなければ BusDatasetFormatError を投げる。 */
export function parseBusDataset(value: unknown): BusDataset {
  const issues = findBusDatasetIssues(value)
  if (issues.length > 0) throw new BusDatasetFormatError(issues)
  return value as BusDataset
}
