import { describe, expect, it } from 'vitest'
import { BUS_STOP_NAMES, buildBusDataset, destinationNameOf, fetchBusRawData, routeNameOf } from '../../src/bus/odpt'
import { NOW, SATURDAYS, SUNDAYS, TODAY, WEEKDAYS, calendar, fakeApi, pole, poleId, rawData, relist, simpleRaw, timetable } from './helpers'

const STOP = ['有明二丁目']
const build = (raw = simpleRaw(), stops: readonly string[] = STOP) => buildBusDataset(raw, NOW, stops)
const directionsOf = (raw = simpleRaw(), route = '海01') => {
  const result = build(raw)
  expect(result.problems).toEqual([])
  const found = result.dataset?.stops[0]?.routes.find((entry) => entry.name === route)
  if (!found) throw new Error(`${route} が無い`)
  return found.directions
}
/** のりば1（門前仲町方面）だけの材料 */
const onePole = (timetables: Array<Record<string, unknown>>, calendars: Array<Record<string, unknown>>) => rawData({ 有明二丁目: [1] }, timetables, calendars)
const toMonzen = (calendarCode: string, times: string[], id?: string) =>
  timetable({ stop: '有明二丁目', pole: 1, calendar: calendarCode, trips: times.map((time) => [time, '門前仲町']), id })
const timetablesAt = (raw: ReturnType<typeof simpleRaw>, number: number) => raw.timetables[poleId('有明二丁目', number)] as Array<Record<string, unknown>>

describe('公式の表記の読み替え', () => {
  it('系統名は、全角を半角にし、英字の別名を落とす', () => {
    expect(routeNameOf('海０１（ＫＭ０１）:有明二丁目:門前仲町:平日')).toBe('海01')
    expect(routeNameOf('都０５－２:有明二丁目:東京駅丸の内南口:平日')).toBe('都05-2')
    expect(routeNameOf('東１６:都橋住宅前:東京ビッグサイト:土曜')).toBe('東16')
    expect(routeNameOf('')).toBe('')
  })

  it('行き先は、「：」より後の経路の補足を落とす', () => {
    expect(destinationNameOf('東京テレポート駅前：台場二→テレポ直')).toBe('東京テレポート駅前')
    expect(destinationNameOf('有明一丁目')).toBe('有明一丁目')
  })
})

describe('buildBusDataset: 停留所 → 系統 → 方面 → その日のダイヤ にまとめる', () => {
  it('のりばごとに方面を作り、平日・土曜・休日のダイヤと運行日を持たせる', () => {
    const result = build()
    expect(result).toMatchObject({ problems: [], warnings: [] })
    expect(result.dataset).toEqual({
      schemaVersion: 2,
      generatedAt: NOW.toISOString(),
      sourceUpdatedAt: '2026-11-26T03:08:07+09:00',
      stops: [
        {
          name: '有明二丁目',
          routes: [
            {
              name: '海01',
              directions: [
                {
                  destination: '門前仲町',
                  schedules: [
                    { kinds: ['weekday'], dates: WEEKDAYS, departures: ['06:46', '06:50'] },
                    { kinds: ['saturday'], dates: SATURDAYS, departures: ['06:48'] },
                    { kinds: ['holiday'], dates: SUNDAYS, departures: ['06:47'] },
                  ],
                },
                {
                  destination: '東京テレポート駅前',
                  schedules: [
                    { kinds: ['weekday'], dates: WEEKDAYS, departures: ['06:35', '06:50'] },
                    { kinds: ['saturday'], dates: SATURDAYS, departures: ['06:51'] },
                    { kinds: ['holiday'], dates: SUNDAYS, departures: ['07:05'] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    })
  })

  it('行き先ごとに分かれた時刻表を1つの方面にまとめ、途中止まりの便には行き先を添える', () => {
    const raw = rawData(
      { 有明二丁目: [2] },
      [
        timetable({ stop: '有明二丁目', pole: 2, calendar: '85-170', trips: [['06:35', '東京テレポート駅前'], ['08:00', '東京テレポート駅前：台場二→テレポ直'], ['09:00', '東京テレポート駅前']] }),
        timetable({ stop: '有明二丁目', pole: 2, calendar: '85-170', trips: [['22:24', '有明一丁目']] }),
        timetable({ stop: '有明二丁目', pole: 2, calendar: '85-170', trips: [['07:10', '台場二丁目']] }),
      ],
      [calendar('85-170', '平日', WEEKDAYS)]
    )
    expect(directionsOf(raw)).toEqual([
      {
        destination: '東京テレポート駅前', // いちばん便の多い行き先が、その方面の行き先
        schedules: [{ kinds: ['weekday'], dates: WEEKDAYS, departures: ['06:35', '07:10 台場二丁目', '08:00', '09:00', '22:24 有明一丁目'] }],
      },
    ])
  })

  it('特定の日だけのカレンダーでも、便が通常と同じなら1つのダイヤにまとめる', () => {
    const raw = onePole(
      [toMonzen('85-170', ['06:46', '06:50']), toMonzen('85-179', ['06:46', '06:50'])],
      [calendar('85-170', '平日', ['2026-11-30', '2026-12-01']), calendar('85-179', null, ['2026-12-02'])]
    )
    expect(directionsOf(raw)[0]?.schedules).toEqual([{ kinds: ['weekday'], dates: ['2026-11-30', '2026-12-01', '2026-12-02'], departures: ['06:46', '06:50'] }])
  })

  it('特定の日だけ便が違うなら、その日のダイヤを別に持つ（種別は付けない）', () => {
    const raw = onePole(
      [toMonzen('85-170', ['06:46']), toMonzen('85-109', ['07:30'])],
      [calendar('85-170', '平日', ['2026-11-30', '2026-12-01']), calendar('85-109', null, ['2026-12-29'])]
    )
    expect(directionsOf(raw)[0]?.schedules).toEqual([
      { kinds: ['weekday'], dates: ['2026-11-30', '2026-12-01'], departures: ['06:46'] },
      { kinds: [], dates: ['2026-12-29'], departures: ['07:30'] },
    ])
  })

  it('土曜と休日が同じ時刻表なら、1つのダイヤが両方の種別を持つ（どちらの曜日の代わりにも使える）', () => {
    const raw = onePole(
      [toMonzen('85-170', ['06:46']), toMonzen('85-160', ['07:00', '08:00']), toMonzen('85-100', ['07:00', '08:00'])],
      [calendar('85-170', '平日', WEEKDAYS), calendar('85-160', '土曜', SATURDAYS), calendar('85-100', '休日', SUNDAYS)]
    )
    expect(directionsOf(raw)[0]?.schedules).toEqual([
      { kinds: ['weekday'], dates: WEEKDAYS, departures: ['06:46'] },
      { kinds: ['saturday', 'holiday'], dates: [...SATURDAYS, ...SUNDAYS], departures: ['07:00', '08:00'] },
    ])
  })

  it('毎日同じ時刻表なら、1つのダイヤが平日・土曜・休日のすべてを持つ', () => {
    const raw = onePole(
      [toMonzen('85-170', ['09:00']), toMonzen('85-160', ['09:00']), toMonzen('85-100', ['09:00'])],
      [calendar('85-170', '平日', WEEKDAYS), calendar('85-160', '土曜', SATURDAYS), calendar('85-100', '休日', SUNDAYS)]
    )
    expect(directionsOf(raw)[0]?.schedules).toEqual([{ kinds: ['weekday', 'saturday', 'holiday'], dates: [...WEEKDAYS, ...SATURDAYS, ...SUNDAYS], departures: ['09:00'] }])
  })

  it('同じ名前のカレンダーが2つのダイヤに分かれるときは、その名前の日を多く含むほうに種別を付ける', () => {
    // 平日のカレンダーが2つ（営業所が2つ）。2日は両方、1日だけ片方が当てはまる
    const raw = onePole(
      [toMonzen('85-170', ['06:46']), toMonzen('81-170', ['07:00'])],
      [calendar('85-170', '平日', ['2026-11-30', '2026-12-01', '2026-12-02']), calendar('81-170', '平日', ['2026-12-01', '2026-12-02'])]
    )
    expect(directionsOf(raw)[0]?.schedules).toEqual([
      { kinds: [], dates: ['2026-11-30'], departures: ['06:46'] },
      { kinds: ['weekday'], dates: ['2026-12-01', '2026-12-02'], departures: ['06:46', '07:00'] },
    ])
  })

  it('同じ日に2つのカレンダーが当てはまる（営業所が2つある系統）ときは、その日の便を合わせる', () => {
    const raw = onePole(
      [toMonzen('85-170', ['06:46', '07:10']), toMonzen('81-170', ['07:00'])],
      [calendar('85-170', '平日', WEEKDAYS), calendar('81-170', '平日', WEEKDAYS)]
    )
    expect(directionsOf(raw)[0]?.schedules).toEqual([{ kinds: ['weekday'], dates: WEEKDAYS, departures: ['06:46', '07:00', '07:10'] }])
  })

  it('運行日は、今日から約2か月先までだけを持つ（過ぎた日・遠い先の日は落とす）', () => {
    const raw = onePole([toMonzen('85-170', ['06:46'])], [calendar('85-170', '平日', ['2026-11-26', '2026-11-27', TODAY, '2027-01-29', '2027-01-31', '2027-02-01', '2027-11-26'])])
    // 今日（11/30）から 62 日後（2027-01-31）まで
    expect(directionsOf(raw)[0]?.schedules[0]?.dates).toEqual([TODAY, '2027-01-29', '2027-01-31'])
  })

  it('公式カレンダーが同じ日を2回挙げていても、運行日は1日として持つ', () => {
    const raw = onePole([toMonzen('85-170', ['06:46'])], [calendar('85-170', '平日', [TODAY, TODAY, '2026-12-01'])])
    const result = build(raw)
    expect(result.problems).toEqual([])
    expect(result.dataset?.stops[0]?.routes[0]?.directions[0]?.schedules[0]?.dates).toEqual([TODAY, '2026-12-01'])
  })

  it('先の特定日だけ走る方面（期間内に走る日が無く、平日・土曜・休日の時刻表も無い）は載せない', () => {
    const raw = simpleRaw()
    timetablesAt(raw, 2).length = 0
    timetablesAt(raw, 2).push(timetable({ stop: '有明二丁目', pole: 2, calendar: '85-999', trips: [['10:00', '東京テレポート駅前']] }))
    ;(raw.calendars as unknown[]).push(calendar('85-999', null, ['2027-08-10']))
    expect(directionsOf(relist(raw)).map((direction) => direction.destination)).toEqual(['門前仲町'])
  })

  it('停留所は指定した順、系統は決めた順（海01 → 都05-2 → 東16 → 都04 → ほかは名前順）に並べる', () => {
    const one = (stop: string, route: string) => timetable({ stop, pole: 1, route, calendar: '85-170', trips: [['06:46', '門前仲町']] })
    const raw = rawData(
      { 有明二丁目: [1], 都橋住宅前: [1] },
      [one('有明二丁目', '都０４'), one('有明二丁目', '東１６'), one('有明二丁目', '急行０５'), one('有明二丁目', '都０５－２'), one('有明二丁目', '海０１（ＫＭ０１）'), one('都橋住宅前', '東１６')],
      [calendar('85-170', '平日', WEEKDAYS)]
    )
    const result = buildBusDataset(raw, NOW, ['都橋住宅前', '有明二丁目'])
    expect(result.problems).toEqual([])
    expect(result.dataset?.stops.map((stop) => [stop.name, stop.routes.map((route) => route.name)])).toEqual([
      ['都橋住宅前', ['東16']],
      ['有明二丁目', ['海01', '都05-2', '東16', '都04', '急行05']],
    ])
  })

  it('公式データの更新日時は、時刻表の中でいちばん新しいもの', () => {
    const raw = simpleRaw()
    timetablesAt(raw, 2)[0]!['dc:date'] = '2026-11-28T03:00:00+09:00'
    expect(build(raw).dataset?.sourceUpdatedAt).toBe('2026-11-28T03:00:00+09:00')
  })
})

describe('buildBusDataset: 採用できないデータ', () => {
  it('停留所が見つからなければ、データを作らない', () => {
    const result = buildBusDataset(simpleRaw(), NOW, ['有明二丁目', '都橋住宅前'])
    expect(result.dataset).toBeNull()
    expect(result.problems).toEqual(['都橋住宅前: 停留所が見つからない'])
  })

  it('別の停留所のデータが返ってきたら、採用しない', () => {
    const raw = simpleRaw()
    raw.poles['有明二丁目'] = [pole('有明二丁目', 1, { 'dc:title': '有明一丁目' })]
    expect(build(raw).problems[0]).toBe('有明二丁目: 別の停留所のデータが返ってきた（有明一丁目）')
  })

  it('時刻表が1件も無ければ、採用しない', () => {
    const raw = onePole([], [calendar('85-170', '平日', WEEKDAYS)])
    expect(build(raw)).toMatchObject({ dataset: null, problems: ['有明二丁目: 時刻表が1件も無い'] })
  })

  it('時刻表が指す運行カレンダーが無ければ、採用しない', () => {
    const raw = simpleRaw()
    raw.calendars = (raw.calendars as Array<Record<string, unknown>>).filter((entry) => !String(entry['owl:sameAs']).endsWith('85-160'))
    const result = build(raw)
    expect(result.dataset).toBeNull()
    expect(result.problems[0]).toMatch(/有明二丁目 海01（のりば1）: 運行カレンダー odpt\.Calendar:Specific\.Toei\.85-160 が見つからない/)
  })

  it('運行カレンダーを1件も読み取れなければ、採用しない', () => {
    const raw = simpleRaw()
    raw.calendars = { message: 'error' }
    expect(build(raw).problems).toContain('運行カレンダーを1件も読み取れない')
  })

  it('運行カレンダーの名前が平日・土曜・休日のどれでもなければ、採用しない（名前の付け方が変わったら気づく）', () => {
    const raw = simpleRaw()
    raw.calendars = [calendar('85-170', '平日', WEEKDAYS), calendar('85-160', '土曜日', SATURDAYS), calendar('85-100', '休日', SUNDAYS)]
    const result = build(raw)
    expect(result.dataset).toBeNull()
    expect(result.problems).toEqual(['運行カレンダーに、知らない名前（土曜日）がある（平日・土曜・休日のどれにも当たらない）'])
  })

  it('読み取れない便（時刻の形が違う・行き先が無い）があれば、採用しない', () => {
    for (const trip of [['6:46', '門前仲町'], ['06:46', '']] as Array<[string, string]>) {
      const raw = onePole([timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [trip] })], [calendar('85-170', '平日', WEEKDAYS)])
      const result = build(raw)
      expect(result.dataset).toBeNull()
      expect(result.problems[0]).toMatch(/^有明二丁目 海01: 読み取れない便がある/)
    }
  })

  it('発車時刻の無い便（到着時刻だけの便）は、発車する便として読まない', () => {
    const raw = onePole([toMonzen('85-170', ['06:46'])], [calendar('85-170', '平日', WEEKDAYS)])
    const objects = timetablesAt(raw, 1)[0]!['odpt:busstopPoleTimetableObject'] as Array<Record<string, unknown>>
    objects.push({ 'odpt:arrivalTime': '18:00', 'odpt:destinationSign': '有明二丁目', 'odpt:isMidnight': false })
    const result = build(raw)
    expect(result.dataset).toBeNull()
    expect(result.problems[0]).toMatch(/^有明二丁目 海01: 読み取れない便がある（.*18:00/)
  })

  it('便の一覧が無い時刻表・便の形をしていない項目があれば、採用しない', () => {
    const noObjects = onePole([toMonzen('85-170', ['06:46'])], [calendar('85-170', '平日', WEEKDAYS)])
    delete timetablesAt(noObjects, 1)[0]!['odpt:busstopPoleTimetableObject']
    expect(build(noObjects).problems[0]).toMatch(/^有明二丁目 海01: 便の一覧が無い時刻表がある/)

    const notAnObject = onePole([toMonzen('85-170', ['06:46'])], [calendar('85-170', '平日', WEEKDAYS)])
    ;(timetablesAt(notAnObject, 1)[0]!['odpt:busstopPoleTimetableObject'] as unknown[]).push('06:50')
    expect(build(notAnObject).problems[0]).toMatch(/^有明二丁目 海01: 読み取れない便がある/)
  })

  it('2つののりばが同じ行き先になる（方面を区別できない）ときは、採用しない', () => {
    const raw = rawData(
      { 有明二丁目: [1, 2] },
      [
        timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['06:46', '門前仲町']] }),
        timetable({ stop: '有明二丁目', pole: 2, calendar: '85-170', trips: [['06:50', '門前仲町']] }),
      ],
      [calendar('85-170', '平日', WEEKDAYS)]
    )
    expect(build(raw).problems).toEqual(['有明二丁目 海01: 複数の方面が同じ行き先（門前仲町・門前仲町）になっている'])
  })

  it('同じ名前の別の停留所が返ってきても、のりばの番号が同じというだけで便を混ぜない', () => {
    const raw = simpleRaw()
    // 別の停留所（ID が違う）の「のりば1」。行き先は同じ門前仲町
    const other = 'odpt.BusstopPole:Toei.AriakeNichome.9999.1'
    const extra = timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['12:00', '門前仲町']], id: 'other' })
    ;(raw.poles['有明二丁目'] as unknown[]).push(pole('有明二丁目', 1, { 'owl:sameAs': other }))
    raw.timetables[other] = [extra]
    expect(build(relist(raw)).problems).toEqual(['有明二丁目 海01: 複数の方面が同じ行き先（門前仲町・門前仲町・東京テレポート駅前）になっている'])
  })

  it('停留所の応答が配列でない（エラーの応答など）ときは、採用しない', () => {
    const raw = simpleRaw()
    raw.poles['有明二丁目'] = { error: 'rate limit' }
    expect(build(raw).problems).toEqual(['有明二丁目: 停留所が見つからない'])
  })
})

describe('buildBusDataset: 取得した時刻表を、公式の一覧と照合する', () => {
  it('のりば1つの時刻表の応答が配列でない（エラーの応答など）ときは、採用しない', () => {
    const raw = simpleRaw()
    raw.timetables[poleId('有明二丁目', 2)] = { error: 'rate limit' }
    const result = build(raw)
    expect(result.dataset).toBeNull()
    expect(result.problems).toEqual(['有明二丁目（のりば2）: 時刻表の応答が一覧の形ではない'])
  })

  it('のりば1つの時刻表が空で返ってきたら、採用しない（その方面が黙って消えるのを防ぐ）', () => {
    const raw = simpleRaw()
    raw.timetables[poleId('有明二丁目', 2)] = []
    const result = build(raw)
    expect(result.dataset).toBeNull()
    expect(result.problems).toEqual(['有明二丁目（のりば2）: 時刻表が公式の一覧と合わない（一覧 3 件・取得 0 件。不足 3 件・一覧に無いもの 0 件）'])
  })

  it('時刻表が1つ欠けて返ってきたら、採用しない', () => {
    const raw = simpleRaw()
    timetablesAt(raw, 1).pop()
    expect(build(raw).problems).toEqual(['有明二丁目（のりば1）: 時刻表が公式の一覧と合わない（一覧 3 件・取得 2 件。不足 1 件・一覧に無いもの 0 件）'])
  })

  it('公式の一覧に無い時刻表が返ってきたら、採用しない', () => {
    const raw = simpleRaw()
    timetablesAt(raw, 1).push(toMonzen('85-170', ['12:00'], 'extra'))
    expect(build(raw).problems).toEqual(['有明二丁目（のりば1）: 時刻表が公式の一覧と合わない（一覧 3 件・取得 4 件。不足 0 件・一覧に無いもの 1 件）'])
  })

  it('同じ時刻表が2回返ってきたら、採用しない（同じ便を2回載せない）', () => {
    const raw = simpleRaw()
    timetablesAt(raw, 1).push(timetablesAt(raw, 1)[0]!)
    expect(build(raw).problems).toEqual(['有明二丁目（のりば1）: 同じ時刻表が2回返ってきた'])
  })

  it('のりばの情報に時刻表の一覧が無ければ、照合できないので採用しない', () => {
    const raw = simpleRaw()
    delete (raw.poles['有明二丁目'] as Array<Record<string, unknown>>)[0]!['odpt:busstopPoleTimetable']
    expect(build(raw).problems).toEqual(['有明二丁目（のりば1）: のりばの情報に時刻表の一覧が無く、件数を照合できない'])
  })

  it('時刻表の形をしていない項目・ID の無い時刻表があれば、採用しない', () => {
    const notAnObject = simpleRaw()
    timetablesAt(notAnObject, 1).push('oops' as never)
    expect(build(notAnObject).problems).toEqual(['有明二丁目（のりば1）: 読み取れない時刻表がある'])

    const noId = simpleRaw()
    delete timetablesAt(noId, 1)[0]!['owl:sameAs']
    expect(build(noId).problems).toEqual(['有明二丁目（のりば1）: 読み取れない時刻表がある'])
  })
})

describe('buildBusDataset: 採用するが、知らせること', () => {
  it('24時以降の便は載せず、その本数を知らせる', () => {
    const raw = onePole(
      [timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['23:50', '門前仲町'], ['00:10', '門前仲町', { 'odpt:isMidnight': true }]] })],
      [calendar('85-170', '平日', WEEKDAYS)]
    )
    const result = build(raw)
    expect(result.warnings).toEqual(['24時以降の便（1 本）は載せていません'])
    expect(result.dataset?.stops[0]?.routes[0]?.directions[0]?.schedules[0]?.departures).toEqual(['23:50'])
  })

  it('平日などの時刻表はあるのに、公式カレンダーが期間内の日を挙げていなければ、ダイヤは残して知らせる', () => {
    const raw = onePole(
      [toMonzen('85-170', ['06:46']), toMonzen('85-160', ['07:00'])],
      [calendar('85-170', '平日', WEEKDAYS), calendar('85-160', '土曜', ['2027-03-06'])] // 土曜の日付は、期間（62日先まで）の外
    )
    const result = build(raw)
    expect(result.problems).toEqual([])
    expect(result.warnings).toEqual([
      '有明二丁目 海01（のりば1）: 「土曜」の運行カレンダーに、今日から 62 日先までの日が1日もありません（その曜日は、推定のダイヤとして表示します）',
    ])
    // 運行日の無いダイヤとして残る（落とすと、土曜は「運行なし」と表示されてしまう）
    expect(result.dataset?.stops[0]?.routes[0]?.directions[0]?.schedules).toEqual([
      { kinds: ['weekday'], dates: WEEKDAYS, departures: ['06:46'] },
      { kinds: ['saturday'], dates: [], departures: ['07:00'] },
    ])
  })

  it('期間内の日が無い種別の時刻表が、ほかの種別と同じなら、そのダイヤに種別を足す', () => {
    const raw = onePole(
      [toMonzen('85-170', ['06:46']), toMonzen('85-160', ['06:46'])],
      [calendar('85-170', '平日', WEEKDAYS), calendar('85-160', '土曜', [])]
    )
    const result = build(raw)
    expect(result.warnings).toHaveLength(1)
    expect(result.dataset?.stops[0]?.routes[0]?.directions[0]?.schedules).toEqual([{ kinds: ['weekday', 'saturday'], dates: WEEKDAYS, departures: ['06:46'] }])
  })

  it('平日・土曜・休日のどの時刻表も無い方面（特定の日だけ走る）は、載せたうえで知らせる', () => {
    const raw = onePole([toMonzen('85-109', ['07:30'])], [calendar('85-109', null, ['2026-12-29'])])
    const result = build(raw)
    expect(result.problems).toEqual([])
    expect(result.warnings).toEqual([
      '有明二丁目 海01（のりば1）: 平日・土曜・休日のどの時刻表も無く、特定の日だけ走る方面です（公式カレンダーに無い日は「運行なし」と表示します）',
      // 今日（11/30）は、この方面の運行日ではない
      '公式の運行カレンダーに今日（2026-11-30）が載っていない方面が 1/1 あります（曜日から推定したダイヤを表示します）',
    ])
  })

  it('同じ時刻・同じ行き先の便が重なって載っていたら、知らせる', () => {
    // 別の時刻表（ID は違う）が、同じ日に同じ便を挙げている
    const raw = onePole([toMonzen('85-170', ['06:46', '07:00']), toMonzen('85-170', ['07:00'], 'again')], [calendar('85-170', '平日', WEEKDAYS)])
    const result = build(raw)
    expect(result.problems).toEqual([])
    expect(result.warnings).toEqual(['同じ時刻・同じ行き先の便が、重なって載っています（1 本。公式データの重複の可能性）'])
  })

  it('公式の運行カレンダーに今日が載っていない方面が大半なら、知らせる', () => {
    const raw = simpleRaw()
    raw.calendars = [calendar('85-170', '平日', ['2026-12-01', '2026-12-02']), calendar('85-160', '土曜', SATURDAYS), calendar('85-100', '休日', SUNDAYS)]
    const result = build(raw)
    expect(result.dataset).not.toBeNull()
    expect(result.warnings).toEqual(['公式の運行カレンダーに今日（2026-11-30）が載っていない方面が 2/2 あります（曜日から推定したダイヤを表示します）'])
  })

  it('一部の方面だけなら（年末年始など、公式が日付をまだ割り当てていない場合）、知らせない', () => {
    const raw = simpleRaw()
    // のりば2（東京テレポート方面）の平日カレンダーだけ、今日が抜けている
    for (const entry of timetablesAt(raw, 2)) {
      if (String(entry['odpt:calendar']).endsWith('85-170')) entry['odpt:calendar'] = 'odpt.Calendar:Specific.Toei.85-171'
    }
    ;(raw.calendars as unknown[]).push(calendar('85-171', '平日', ['2026-12-01']))
    expect(build(raw)).toMatchObject({ problems: [], warnings: [] })
  })
})

describe('fetchBusRawData: 公開 API から材料を集める', () => {
  it('停留所ごとにのりばを調べ、のりばごとの時刻表と、運行カレンダーを取得する', async () => {
    const api = fakeApi(simpleRaw())
    const raw = await fetchBusRawData(api.fetchText, STOP)
    expect(api.requests).toEqual([
      `https://api-public.odpt.org/api/v4/odpt:BusstopPole?dc:title=${encodeURIComponent('有明二丁目')}&odpt:operator=odpt.Operator%3AToei`,
      `https://api-public.odpt.org/api/v4/odpt:BusstopPoleTimetable?odpt:busstopPole=${encodeURIComponent(poleId('有明二丁目', 1))}`,
      `https://api-public.odpt.org/api/v4/odpt:BusstopPoleTimetable?odpt:busstopPole=${encodeURIComponent(poleId('有明二丁目', 2))}`,
      'https://api-public.odpt.org/api/v4/odpt:Calendar?odpt:operator=odpt.Operator%3AToei',
    ])
    // 取得した材料から、同じデータが組み立てられる
    expect(buildBusDataset(raw, NOW, STOP).dataset).toEqual(build().dataset)
  })

  it('JSON でない応答は、どの取得かを添えて失敗にする', async () => {
    await expect(fetchBusRawData(async () => '<html>503</html>', STOP)).rejects.toThrow('有明二丁目 の停留所情報: JSON として読み取れない')
  })

  it('時刻表を載せる停留所は、有明二丁目・有明小中学校前・都橋住宅前', () => {
    expect(BUS_STOP_NAMES).toEqual(['有明二丁目', '有明小中学校前', '都橋住宅前'])
  })
})
