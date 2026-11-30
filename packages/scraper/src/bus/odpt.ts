/**
 * 都バスの時刻表を、公共交通オープンデータセンター（ODPT）の公開 API から取得して組み立てる。
 *
 * - 利用登録・API キーは不要（東京都交通局のデータは CC BY 4.0 で公開されている）
 * - 停留所ののりば（ポール）ごと・行き先ごと・運行カレンダーごとに分かれた時刻表を、
 *   「停留所 → 系統 → 方面 → その日のダイヤ」にまとめ直す
 * - どの日にどのダイヤで走るかは、公式の運行カレンダー（日付の一覧）から決める。曜日や祝日から推測しない
 *
 * 取得（fetchBusRawData）と組み立て（buildBusDataset）を分けてあり、組み立ては HTTP 無しでテストできる。
 */
import {
  BUS_SCHEMA_VERSION,
  addDays,
  isISODate,
  parseBusDataset,
  tokyoDateOf,
  writeBusDeparture,
  type BusDataset,
  type BusDayKind,
  type BusDirection,
  type BusRoute,
  type BusSchedule,
  type BusStop,
  type ISODate,
} from '@ariake/shared'
import type { FetchText } from '../http'

const API = 'https://api-public.odpt.org/api/v4'
const OPERATOR = 'odpt.Operator:Toei'

/** 時刻表を載せる停留所（路線に沿った順: 東京テレポート側 → 東雲側） */
export const BUS_STOP_NAMES: readonly string[] = ['有明二丁目', '有明小中学校前', '都橋住宅前']

/**
 * 運行カレンダーを、今日から何日先まで持つか。
 * 公式は1年先まで出しているが、このデータは毎日作り直すので、先の分は要らない。
 * 更新が止まってこの日数を過ぎると、Web は曜日からダイヤを推定し、その旨を画面に出す。
 */
export const CALENDAR_HORIZON_DAYS = 62

/** 系統を並べる順。ここに無い系統は、その後ろに名前順で並べる */
const ROUTE_ORDER = ['海01', '都05-2', '東16', '都04']

const DAY_KIND_BY_TITLE: Record<string, BusDayKind> = { 平日: 'weekday', 土曜: 'saturday', 休日: 'holiday' }
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** API から受け取ったままの材料 */
export interface BusRawData {
  /** 停留所名 → BusstopPole の応答 */
  poles: Record<string, unknown>
  /** のりば（ポール）の ID → BusstopPoleTimetable の応答 */
  timetables: Record<string, unknown>
  /** Calendar の応答 */
  calendars: unknown
}

export interface BusBuildResult {
  /** 組み立てに失敗したら null（`problems` に理由） */
  dataset: BusDataset | null
  /** データとして採用できない理由 */
  problems: string[]
  /** 採用はしたが、人が知っておくべきこと */
  warnings: string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const asString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** "海０１（ＫＭ０１）:有明二丁目:門前仲町:平日" → "海01"（全角英数字を半角にし、英字の別名を落とす） */
export function routeNameOf(timetableTitle: string): string {
  const head = (timetableTitle.split(':')[0] ?? '').normalize('NFKC')
  return head.replace(/\(.*$/, '').trim()
}

/** 行き先の表示 "東京テレポート駅前：台場二→テレポ直" → "東京テレポート駅前"（「：」より後は経路の補足） */
export function destinationNameOf(sign: string): string {
  return (sign.split(/[：:]/)[0] ?? '').trim()
}

interface Trip {
  time: string
  destination: string
}

interface DirectionMaterial {
  stop: string
  route: string
  /** のりばの番号（方面を並べる順に使う） */
  pole: string
  /** 運行カレンダーの ID → その日に走る便 */
  tripsByCalendar: Map<string, Trip[]>
}

interface CalendarInfo {
  kind: BusDayKind | null
  dates: ISODate[]
}

/** 運行カレンダーを読む。日付は `from`〜`to` の範囲だけを残す。 */
function readCalendars(raw: unknown, from: ISODate, to: ISODate, problems: string[]): Map<string, CalendarInfo> {
  const calendars = new Map<string, CalendarInfo>()
  for (const entry of asArray(raw)) {
    if (!isRecord(entry)) continue
    const id = asString(entry['owl:sameAs'])
    if (id === '') continue
    const dates = [...new Set(asArray(entry['odpt:day']).filter(isISODate))].filter((date) => date >= from && date <= to).sort()
    calendars.set(id, { kind: DAY_KIND_BY_TITLE[asString(entry['dc:title'])] ?? null, dates })
  }
  if (calendars.size === 0) problems.push('運行カレンダーを1件も読み取れない')
  return calendars
}

const compareRoutes = (a: string, b: string): number => {
  const rank = (name: string) => (ROUTE_ORDER.includes(name) ? ROUTE_ORDER.indexOf(name) : ROUTE_ORDER.length)
  return rank(a) - rank(b) || a.localeCompare(b, 'ja')
}

/** 件数の多い順に並べたときの先頭（同数なら名前順）。 */
function mostCommon(values: string[]): string {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'))[0]?.[0] ?? ''
}

/** 1つの方面（系統 × のりば）について、日ごとの便をまとめ、同じ内容の日を1つのダイヤにする。 */
function buildDirection(material: DirectionMaterial, calendars: Map<string, CalendarInfo>, problems: string[]): BusDirection | null {
  const where = `${material.stop} ${material.route}（のりば${material.pole}）`
  const allTrips = [...material.tripsByCalendar.values()].flat()
  const destination = mostCommon(allTrips.map((trip) => trip.destination))
  if (destination === '') {
    problems.push(`${where}: 行き先を読み取れない`)
    return null
  }

  // 日付 → その日に当てはまる運行カレンダー（営業所が複数ある系統は、同じ日に複数が当てはまる）
  const calendarsByDate = new Map<ISODate, string[]>()
  for (const calendarId of material.tripsByCalendar.keys()) {
    const calendar = calendars.get(calendarId)
    if (!calendar) {
      problems.push(`${where}: 運行カレンダー ${calendarId} が見つからない`)
      return null
    }
    // 期間内に1日も無いカレンダー（数か月先の特定日など）は、いまは使わない
    for (const date of calendar.dates) calendarsByDate.set(date, [...(calendarsByDate.get(date) ?? []), calendarId])
  }

  // 当てはまるカレンダーの組み合わせが同じ日は、同じダイヤになる
  const groups = new Map<string, { calendarIds: string[]; dates: ISODate[] }>()
  for (const [date, calendarIds] of calendarsByDate) {
    const key = [...calendarIds].sort().join('|')
    const group = groups.get(key) ?? { calendarIds: [...calendarIds].sort(), dates: [] }
    group.dates.push(date)
    groups.set(key, group)
  }

  // 便の内容まで同じなら、カレンダーが違っても1つのダイヤにまとめる（特定日のダイヤが通常と同じ場合など）
  interface Draft {
    schedule: BusSchedule
    /** 「平日」などの名前の付いたカレンダーから来た日数 */
    namedDays: Record<BusDayKind, number>
  }
  const drafts = new Map<string, Draft>()
  for (const group of groups.values()) {
    const departures = group.calendarIds
      .flatMap((calendarId) => material.tripsByCalendar.get(calendarId) ?? [])
      .sort((a, b) => a.time.localeCompare(b.time) || a.destination.localeCompare(b.destination, 'ja'))
      .map((trip) => writeBusDeparture({ time: trip.time, destination: trip.destination === destination ? null : trip.destination }))
    // その日に便が無い組み合わせ（カレンダーはあるが時刻表が空）は、ダイヤにしない
    if (departures.length === 0) continue
    const signature = JSON.stringify(departures)
    const draft = drafts.get(signature) ?? { schedule: { kind: null, dates: [], departures }, namedDays: { weekday: 0, saturday: 0, holiday: 0 } }
    drafts.set(signature, draft)
    draft.schedule.dates.push(...group.dates)
    for (const kind of new Set(group.calendarIds.map((calendarId) => calendars.get(calendarId)?.kind ?? null))) {
      if (kind !== null) draft.namedDays[kind] += group.dates.length
    }
  }
  // 期間内に走る日が1日も無い方面（季節運行など）は載せない
  if (drafts.size === 0) return null

  // 平日・土曜・休日の名前は、その名前のカレンダーの日を最も多く含むダイヤに1つだけ付ける
  //（公式カレンダーの期間外の日に、曜日から代わりのダイヤを選ぶための目印）
  const list = [...drafts.values()]
  for (const kind of ['weekday', 'saturday', 'holiday'] as const) {
    const best = list.filter((draft) => draft.namedDays[kind] > 0 && draft.schedule.kind === null).sort((a, b) => b.namedDays[kind] - a.namedDays[kind])[0]
    if (best) best.schedule.kind = kind
  }

  const schedules = list
    .map((draft) => ({ ...draft.schedule, dates: [...draft.schedule.dates].sort() }))
    .sort((a, b) => (a.dates[0] ?? '').localeCompare(b.dates[0] ?? ''))
  return { destination, schedules }
}

/**
 * API の応答から、バス時刻表のデータを組み立てる。
 * 読み取れない・筋が通らない箇所があれば `problems` に入れ、データは返さない（前回のデータを使い続ける）。
 */
export function buildBusDataset(raw: BusRawData, now: Date, stopNames: readonly string[] = BUS_STOP_NAMES): BusBuildResult {
  const problems: string[] = []
  const warnings: string[] = []
  const today = tokyoDateOf(now)
  const calendars = readCalendars(raw.calendars, today, addDays(today, CALENDAR_HORIZON_DAYS), problems)

  const materials = new Map<string, DirectionMaterial>()
  let sourceUpdatedAt = ''
  let midnightTrips = 0

  for (const stopName of stopNames) {
    const poles = asArray(raw.poles[stopName]).filter(isRecord)
    if (poles.length === 0) {
      problems.push(`${stopName}: 停留所が見つからない`)
      continue
    }
    for (const pole of poles) {
      const poleId = asString(pole['owl:sameAs'])
      if (asString(pole['dc:title']) !== stopName || poleId === '') {
        problems.push(`${stopName}: 別の停留所のデータが返ってきた（${asString(pole['dc:title']) || '名前なし'}）`)
        continue
      }
      const poleNumber = asString(pole['odpt:busstopPoleNumber']) || poleId.split('.').pop() || ''

      for (const timetable of asArray(raw.timetables[poleId])) {
        if (!isRecord(timetable)) continue
        const route = routeNameOf(asString(timetable['dc:title']))
        const calendarId = asString(timetable['odpt:calendar'])
        if (route === '' || calendarId === '') {
          problems.push(`${stopName}: 系統名または運行カレンダーの無い時刻表がある（${asString(timetable['owl:sameAs'])}）`)
          continue
        }
        const updated = asString(timetable['dc:date'])
        if (updated > sourceUpdatedAt) sourceUpdatedAt = updated

        const key = `${stopName}|${route}|${poleNumber}`
        const material = materials.get(key) ?? { stop: stopName, route, pole: poleNumber, tripsByCalendar: new Map<string, Trip[]>() }
        materials.set(key, material)
        const trips = material.tripsByCalendar.get(calendarId) ?? []
        material.tripsByCalendar.set(calendarId, trips)

        for (const object of asArray(timetable['odpt:busstopPoleTimetableObject'])) {
          if (!isRecord(object)) continue
          // 24時以降の便は「前の日の続き」として載っている。1日の表に並べられないので載せない
          if (object['odpt:isMidnight'] === true) {
            midnightTrips++
            continue
          }
          const time = asString(object['odpt:departureTime']) || asString(object['odpt:arrivalTime'])
          const destination = destinationNameOf(asString(object['odpt:destinationSign']))
          if (!TIME.test(time) || destination === '') {
            problems.push(`${stopName} ${route}: 読み取れない便がある（${JSON.stringify(object).slice(0, 120)}）`)
            continue
          }
          trips.push({ time, destination })
        }
      }
    }
  }

  const stops: BusStop[] = []
  for (const stopName of stopNames) {
    const ofStop = [...materials.values()].filter((material) => material.stop === stopName)
    const routes: BusRoute[] = []
    for (const routeName of [...new Set(ofStop.map((material) => material.route))].sort(compareRoutes)) {
      const directions = ofStop
        .filter((material) => material.route === routeName && [...material.tripsByCalendar.values()].some((trips) => trips.length > 0))
        .sort((a, b) => a.pole.localeCompare(b.pole, 'ja', { numeric: true }))
        .map((material) => buildDirection(material, calendars, problems))
        .filter((direction): direction is BusDirection => direction !== null)

      // 同じ系統の2つののりばが、同じ行き先になることは無いはず（あれば、方面を区別できない）
      const destinations = directions.map((direction) => direction.destination)
      if (new Set(destinations).size !== destinations.length) {
        problems.push(`${stopName} ${routeName}: 複数の方面が同じ行き先（${destinations.join('・')}）になっている`)
        continue
      }
      if (directions.length > 0) routes.push({ name: routeName, directions })
    }
    // すでにこの停留所の問題を挙げていれば、その結果としての「1件も無い」は重ねて書かない
    if (routes.length === 0 && !problems.some((problem) => problem.startsWith(stopName))) {
      problems.push(`${stopName}: 時刻表が1件も無い`)
    }
    if (routes.length > 0) stops.push({ name: stopName, routes })
  }

  if (sourceUpdatedAt === '' && problems.length === 0) problems.push('公式データの更新日時を読み取れない')
  if (midnightTrips > 0) warnings.push(`24時以降の便（${midnightTrips} 本）は載せていません`)

  // 公式の運行カレンダーに今日が載っていない方面は、Web が曜日からダイヤを推定して出す。
  // 一部（年末年始など、公式が日付をまだ割り当てていない場合）なら起こりうるが、大半がそうなら公式データの異常
  const directions = stops.flatMap((stop) => stop.routes.flatMap((route) => route.directions))
  const unlisted = directions.filter((direction) => !direction.schedules.some((schedule) => schedule.dates.includes(today))).length
  if (directions.length > 0 && unlisted * 2 > directions.length) {
    warnings.push(`公式の運行カレンダーに今日（${today}）が載っていない方面が ${unlisted}/${directions.length} あります（曜日から推定したダイヤを表示します）`)
  }

  if (problems.length > 0) return { dataset: null, problems, warnings }

  try {
    const dataset = parseBusDataset({
      schemaVersion: BUS_SCHEMA_VERSION,
      generatedAt: now.toISOString(),
      sourceUpdatedAt,
      stops,
    })
    return { dataset, problems, warnings }
  } catch (error) {
    return { dataset: null, problems: [error instanceof Error ? error.message : String(error)], warnings }
  }
}

const parseJson = (text: string, what: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`${what}: JSON として読み取れない`)
  }
}

/** API から、組み立てに必要な材料を取得する（停留所ごと → のりばごと → 運行カレンダー）。 */
export async function fetchBusRawData(fetchText: FetchText, stopNames: readonly string[] = BUS_STOP_NAMES): Promise<BusRawData> {
  const raw: BusRawData = { poles: {}, timetables: {}, calendars: [] }
  for (const stopName of stopNames) {
    const url = `${API}/odpt:BusstopPole?dc:title=${encodeURIComponent(stopName)}&odpt:operator=${encodeURIComponent(OPERATOR)}`
    const poles = parseJson(await fetchText(url), `${stopName} の停留所情報`)
    raw.poles[stopName] = poles
    for (const pole of asArray(poles)) {
      const poleId = isRecord(pole) ? asString(pole['owl:sameAs']) : ''
      if (poleId === '' || poleId in raw.timetables) continue
      const timetableUrl = `${API}/odpt:BusstopPoleTimetable?odpt:busstopPole=${encodeURIComponent(poleId)}`
      raw.timetables[poleId] = parseJson(await fetchText(timetableUrl), `${stopName} の時刻表`)
    }
  }
  raw.calendars = parseJson(await fetchText(`${API}/odpt:Calendar?odpt:operator=${encodeURIComponent(OPERATOR)}`), '運行カレンダー')
  return raw
}
