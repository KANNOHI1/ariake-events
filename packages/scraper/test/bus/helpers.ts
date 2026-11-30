/** 公式オープンデータ（ODPT）の応答を真似た、テスト用の材料を作る。 */
import type { BusRawData } from '../../src/bus/odpt'

const STOP_IDS: Record<string, string> = { 有明二丁目: 'AriakeNichome.77', 有明小中学校前: 'AriakeShoChuGakko.75', 都橋住宅前: 'MiyakobashiJutaku.1502' }

export const poleId = (stop: string, number: number): string => `odpt.BusstopPole:Toei.${STOP_IDS[stop] ?? stop}.${number}`

export const pole = (stop: string, number: number, overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  'owl:sameAs': poleId(stop, number),
  'dc:title': stop,
  'odpt:busstopPoleNumber': String(number),
  // 公式が「こののりばの時刻表」として挙げる一覧。`rawData` / `relist` が、入っている時刻表に合わせて埋める
  'odpt:busstopPoleTimetable': [],
  ...overrides,
})

/** 便: [時刻, 行き先の表示] または [時刻, 行き先の表示, 追加の項目] */
export type Trip = [time: string, sign: string, extra?: Record<string, unknown>]

export interface TimetableSpec {
  stop: string
  pole: number
  /** 公式の系統名（全角）。例: "海０１（ＫＭ０１）" */
  route?: string
  /** 運行カレンダーの番号。例: "85-170" */
  calendar: string
  trips: Trip[]
  updatedAt?: string
  /** 同じのりば・系統・カレンダー・行き先の時刻表を2つ作るときに、ID を分けるための名前 */
  id?: string
}

export const timetable = (spec: TimetableSpec): Record<string, unknown> => ({
  'owl:sameAs': `odpt.BusstopPoleTimetable:Toei.${spec.route ?? 'KM01'}.${spec.stop}.${spec.pole}.${spec.calendar}.${spec.trips[0]?.[1] ?? ''}${spec.id ? `.${spec.id}` : ''}`,
  'dc:title': `${spec.route ?? '海０１（ＫＭ０１）'}:${spec.stop}:${spec.trips[0]?.[1] ?? ''}:平日`,
  'dc:date': spec.updatedAt ?? '2026-11-26T03:08:07+09:00',
  'odpt:calendar': `odpt.Calendar:Specific.Toei.${spec.calendar}`,
  'odpt:busstopPole': poleId(spec.stop, spec.pole),
  'odpt:busstopPoleTimetableObject': spec.trips.map(([time, sign, extra]) => ({
    'odpt:departureTime': time,
    'odpt:destinationSign': sign,
    'odpt:isMidnight': false,
    ...extra,
  })),
})

export const calendar = (code: string, title: string | null, days: string[]): Record<string, unknown> => ({
  'owl:sameAs': `odpt.Calendar:Specific.Toei.${code}`,
  ...(title === null ? {} : { 'dc:title': title }),
  'odpt:day': days,
})

/**
 * のりばごとの「時刻表の一覧」を、いま入っている時刻表に合わせて作り直す。
 * 材料の時刻表を足したり差し替えたりしたあとに呼ぶ（呼ばなければ「公式の一覧と合わない」材料になる）。
 */
export function relist(raw: BusRawData): BusRawData {
  for (const poles of Object.values(raw.poles)) {
    for (const entry of Array.isArray(poles) ? (poles as Array<Record<string, unknown>>) : []) {
      const timetables = raw.timetables[String(entry['owl:sameAs'])]
      entry['odpt:busstopPoleTimetable'] = Array.isArray(timetables) ? timetables.map((timetable) => (timetable as Record<string, unknown>)['owl:sameAs']) : []
    }
  }
  return raw
}

/** 時刻表の一覧から、のりばごとに振り分けた材料を作る。 */
export function rawData(stops: Record<string, number[]>, timetables: Array<Record<string, unknown>>, calendars: Array<Record<string, unknown>>): BusRawData {
  const raw: BusRawData = { poles: {}, timetables: {}, calendars }
  for (const [stop, numbers] of Object.entries(stops)) {
    raw.poles[stop] = numbers.map((number) => pole(stop, number))
    for (const number of numbers) {
      raw.timetables[poleId(stop, number)] = timetables.filter((entry) => entry['odpt:busstopPole'] === poleId(stop, number))
    }
  }
  return relist(raw)
}

/** 材料を、API の URL に応じて返す偽の取得関数（呼ばれた URL を記録する）。 */
export function fakeApi(raw: BusRawData) {
  const requests: string[] = []
  const fetchText = async (url: string): Promise<string> => {
    requests.push(url)
    const parsed = new URL(url)
    if (parsed.host !== 'api-public.odpt.org') throw new Error(`unexpected request: ${url}`)
    if (parsed.pathname.endsWith('/odpt:BusstopPole')) return JSON.stringify(raw.poles[parsed.searchParams.get('dc:title') ?? ''] ?? [])
    if (parsed.pathname.endsWith('/odpt:BusstopPoleTimetable')) return JSON.stringify(raw.timetables[parsed.searchParams.get('odpt:busstopPole') ?? ''] ?? [])
    if (parsed.pathname.endsWith('/odpt:Calendar')) return JSON.stringify(raw.calendars)
    throw new Error(`unexpected request: ${url}`)
  }
  return { fetchText, requests }
}

// 2026-11-30（月）を「今日」とするテスト用の日付
export const NOW = new Date('2026-11-29T21:07:00.000Z') // 日本時間 11/30 06:07
export const TODAY = '2026-11-30'
export const WEEKDAYS = ['2026-11-30', '2026-12-01', '2026-12-02']
export const SATURDAYS = ['2026-12-05']
export const SUNDAYS = ['2026-12-06']

/** 1停留所・1系統・2方面の、いちばん単純な材料 */
export function simpleRaw(): BusRawData {
  return rawData(
    { 有明二丁目: [1, 2] },
    [
      timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['06:46', '門前仲町'], ['06:50', '門前仲町']] }),
      timetable({ stop: '有明二丁目', pole: 1, calendar: '85-160', trips: [['06:48', '門前仲町']] }),
      timetable({ stop: '有明二丁目', pole: 1, calendar: '85-100', trips: [['06:47', '門前仲町']] }),
      timetable({ stop: '有明二丁目', pole: 2, calendar: '85-170', trips: [['06:35', '東京テレポート駅前'], ['06:50', '東京テレポート駅前']] }),
      timetable({ stop: '有明二丁目', pole: 2, calendar: '85-160', trips: [['06:51', '東京テレポート駅前']] }),
      timetable({ stop: '有明二丁目', pole: 2, calendar: '85-100', trips: [['07:05', '東京テレポート駅前']] }),
    ],
    [calendar('85-170', '平日', WEEKDAYS), calendar('85-160', '土曜', SATURDAYS), calendar('85-100', '休日', SUNDAYS)]
  )
}

/** 既定の3停留所（有明二丁目・有明小中学校前・都橋住宅前）すべてに時刻表がある材料 */
export function fullRaw(): BusRawData {
  const stops = ['有明二丁目', '有明小中学校前', '都橋住宅前']
  return rawData(
    Object.fromEntries(stops.map((stop) => [stop, [1, 2]])),
    stops.flatMap((stop) => [
      timetable({ stop, pole: 1, calendar: '85-170', trips: [['06:46', '門前仲町'], ['06:50', '門前仲町']] }),
      timetable({ stop, pole: 2, calendar: '85-170', trips: [['06:35', '東京テレポート駅前']] }),
    ]),
    [calendar('85-170', '平日', WEEKDAYS)]
  )
}
