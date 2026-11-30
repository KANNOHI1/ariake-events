import { describe, expect, it } from 'vitest'
import {
  BusDatasetFormatError,
  busScheduleOn,
  parseBusDataset,
  readBusDeparture,
  writeBusDeparture,
  type BusDataset,
  type BusDirection,
} from '../src/bus'

const direction = (overrides: Partial<BusDirection> = {}): BusDirection => ({
  destination: '門前仲町',
  schedules: [
    { kinds: ['weekday'], dates: ['2026-11-30', '2026-12-01'], departures: ['06:46', '06:50', '22:24 豊洲駅前'] },
    { kinds: ['saturday'], dates: ['2026-12-05'], departures: ['06:48'] },
    { kinds: ['holiday'], dates: ['2026-12-06', '2027-01-01'], departures: ['06:46'] },
  ],
  ...overrides,
})

const dataset = (overrides: Partial<BusDataset> = {}): BusDataset => ({
  schemaVersion: 2,
  generatedAt: '2026-11-29T21:07:30.000Z',
  sourceUpdatedAt: '2026-11-26T03:08:07+09:00',
  stops: [{ name: '有明二丁目', routes: [{ name: '海01', directions: [direction(), direction({ destination: '東京テレポート駅前' })] }] }],
  ...overrides,
})

const issuesOf = (value: unknown): string[] => {
  try {
    parseBusDataset(value)
    return []
  } catch (error) {
    if (error instanceof BusDatasetFormatError) return error.issues
    throw error
  }
}
/** 最初の方面のダイヤを、与えたものに置き換えたデータ */
const withSchedules = (...schedules: Array<Record<string, unknown>>) =>
  dataset({
    stops: [{ name: '有明二丁目', routes: [{ name: '海01', directions: [{ destination: '門前仲町', schedules: schedules as never }] }] }],
  })
const WHERE = '有明二丁目 海01 門前仲町行'

describe('便の書き方（"HH:MM" / "HH:MM 行き先"）', () => {
  it('時刻だけの便は、行き先なし（その方面の行き先まで行く）', () => {
    expect(readBusDeparture('06:46')).toEqual({ time: '06:46', destination: null })
  })

  it('行き先の付いた便は、行き先を分けて読む（行き先に空白があってもよい）', () => {
    expect(readBusDeparture('22:24 有明一丁目')).toEqual({ time: '22:24', destination: '有明一丁目' })
    expect(readBusDeparture('09:00 東京ビッグサイト 駅前')).toEqual({ time: '09:00', destination: '東京ビッグサイト 駅前' })
  })

  it('形の合わないものは null', () => {
    for (const entry of ['', '6:46', '24:00', '12:60', '06:46 ', ' 06:46', '06:46有明', 'abc']) {
      expect(readBusDeparture(entry), JSON.stringify(entry)).toBeNull()
    }
  })

  it('書いて読むと、元に戻る', () => {
    for (const departure of [
      { time: '06:46', destination: null },
      { time: '22:24', destination: '有明一丁目' },
    ]) {
      expect(readBusDeparture(writeBusDeparture(departure))).toEqual(departure)
    }
  })
})

describe('busScheduleOn: その日のダイヤを選ぶ', () => {
  it('公式の運行カレンダーにその日が載っていれば、そのダイヤ（曜日からの推定は使わない）', () => {
    // 2027-01-01 は金曜だが、公式カレンダーでは休日のダイヤ
    const choice = busScheduleOn(direction(), '2027-01-01', 'weekday')
    expect(choice.certain).toBe(true)
    expect(choice.schedule?.kinds).toEqual(['holiday'])
  })

  it('載っていない日は、曜日の種別を持つダイヤで代用し、推定であることを返す', () => {
    const choice = busScheduleOn(direction(), '2026-12-29', 'holiday')
    expect(choice.certain).toBe(false)
    expect(choice.schedule?.kinds).toEqual(['holiday'])
  })

  it('土曜と休日が同じ時刻表（1つのダイヤが両方の種別を持つ）でも、どちらの曜日にも代用できる', () => {
    const merged = direction({
      schedules: [
        { kinds: ['weekday'], dates: ['2026-11-30'], departures: ['06:46'] },
        { kinds: ['saturday', 'holiday'], dates: ['2026-12-05', '2026-12-06'], departures: ['07:00'] },
      ],
    })
    for (const kind of ['saturday', 'holiday'] as const) {
      expect(busScheduleOn(merged, '2026-12-30', kind)).toEqual({ schedule: merged.schedules[1], certain: false })
    }
  })

  it('公式が運行日を1日も挙げていないダイヤも、曜日からの代用には使う', () => {
    const noDates = direction({
      schedules: [
        { kinds: ['saturday'], dates: ['2026-12-05'], departures: ['06:48'] },
        { kinds: ['weekday'], dates: [], departures: ['06:46'] },
      ],
    })
    expect(busScheduleOn(noDates, '2026-11-30', 'weekday')).toEqual({ schedule: noDates.schedules[1], certain: false })
  })

  it('その種別の時刻表を持たない方面（土日祝だけ走る系統の平日など）は、ダイヤなし', () => {
    const weekendOnly = direction({ schedules: [{ kinds: ['saturday'], dates: ['2026-12-05'], departures: ['09:40'] }] })
    expect(busScheduleOn(weekendOnly, '2026-12-07', 'weekday')).toEqual({ schedule: null, certain: false })
  })

  it('種別の無い特定日のダイヤも、日付が載っていれば選ばれる', () => {
    const special = direction({
      schedules: [
        { kinds: ['weekday'], dates: ['2026-11-30'], departures: ['06:46'] },
        { kinds: [], dates: ['2026-12-29'], departures: ['07:00'] },
      ],
    })
    expect(busScheduleOn(special, '2026-12-29', 'weekday').schedule?.departures).toEqual(['07:00'])
    // 特定日のダイヤは、ほかの日の代用には使わない
    expect(busScheduleOn(special, '2026-12-30', 'weekday').schedule?.departures).toEqual(['06:46'])
  })
})

describe('parseBusDataset: 形の検証', () => {
  it('正しいデータは、そのまま通す', () => {
    const value = dataset()
    expect(parseBusDataset(value)).toBe(value)
  })

  it('版が違うデータは受け付けない（古い形のファイルを、新しい形として読まない）', () => {
    expect(issuesOf({ ...dataset(), schemaVersion: 1 })).toEqual(['schemaVersion が 2 ではない: 1'])
  })

  it('日時の形を確かめる', () => {
    expect(issuesOf(dataset({ generatedAt: '2026-11-29' }))).toContain('generatedAt が不正')
    expect(issuesOf(dataset({ sourceUpdatedAt: 'x' }))).toContain('sourceUpdatedAt が不正')
  })

  it('停留所・系統・方面が空なら不正', () => {
    expect(issuesOf(dataset({ stops: [] }))).toContain('stops が空')
    expect(issuesOf(dataset({ stops: [{ name: '有明二丁目', routes: [] }] }))).toContain('有明二丁目: routes が空')
    expect(issuesOf(dataset({ stops: [{ name: '有明二丁目', routes: [{ name: '海01', directions: [] }] }] }))).toContain('有明二丁目 海01: directions が空')
  })

  it('停留所・系統・方面の名前の重複を見つける', () => {
    const stop = dataset().stops[0] as BusDataset['stops'][number]
    expect(issuesOf(dataset({ stops: [stop, stop] }))).toContain('stops: name が重複: 有明二丁目')
    const sameDestination = dataset({ stops: [{ name: '有明二丁目', routes: [{ name: '海01', directions: [direction(), direction()] }] }] })
    expect(issuesOf(sameDestination)).toContain('有明二丁目 海01: destination が重複: 門前仲町')
  })

  it('便の形・並びを確かめる', () => {
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: ['2026-11-30'], departures: [] }))).toContain(`${WHERE}: departures が空`)
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: ['2026-11-30'], departures: ['25:00'] }))).toContain(`${WHERE}: 不正な便: "25:00"`)
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: ['2026-11-30'], departures: [{ time: '06:46' }] }))[0]).toContain('不正な便')
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: ['2026-11-30'], departures: ['07:00', '06:46'] }))).toContain(`${WHERE}: 発車時刻が昇順でない: 06:46`)
    // 同じ時刻に2便（行き先違いなど）は、あってよい
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: ['2026-11-30'], departures: ['07:00', '07:00 有明一丁目'] }))).toEqual([])
  })

  it('運行日の形・並びを確かめる', () => {
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: ['2026-02-30'], departures: ['06:46'] }))).toContain(`${WHERE}: dates に不正な日付: 2026-02-30`)
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: ['2026-12-01', '2026-11-30'], departures: ['06:46'] }))).toContain(
      `${WHERE}: dates が昇順でない、または重複: 2026-11-30`
    )
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: '2026-11-30', departures: ['06:46'] }))).toContain(`${WHERE}: dates が配列ではない`)
  })

  it('運行日が空でよいのは、種別を持つダイヤだけ（曜日からの代用に使える）', () => {
    expect(issuesOf(withSchedules({ kinds: ['weekday'], dates: [], departures: ['06:46'] }))).toEqual([])
    expect(issuesOf(withSchedules({ kinds: [], dates: [], departures: ['06:46'] }))).toEqual([`${WHERE}: dates も kinds も空（どの日にも使われないダイヤ）`])
  })

  it('種別の形を確かめる', () => {
    expect(issuesOf(withSchedules({ kinds: ['everyday'], dates: ['2026-11-30'], departures: ['06:46'] }))).toContain(`${WHERE}: kinds が不正: everyday`)
    expect(issuesOf(withSchedules({ kinds: ['weekday', 'weekday'], dates: ['2026-11-30'], departures: ['06:46'] }))).toContain(`${WHERE}: kinds に重複がある`)
    // 以前の形（kind: 'weekday'）のままのデータは通さない
    expect(issuesOf(withSchedules({ kind: 'weekday', dates: ['2026-11-30'], departures: ['06:46'] }))).toContain(`${WHERE}: kinds が配列ではない`)
  })

  it('同じ日が2つのダイヤに入っていると、どちらを出すか決められないので不正', () => {
    const value = withSchedules(
      { kinds: ['weekday'], dates: ['2026-11-30'], departures: ['06:46'] },
      { kinds: [], dates: ['2026-11-30'], departures: ['07:00'] }
    )
    expect(issuesOf(value)).toContain(`${WHERE}: 2026-11-30 が複数のダイヤに入っている`)
  })

  it('同じ種別（平日など）を2つのダイヤが持つと、カレンダーに無い日の代用を選べないので不正', () => {
    const value = withSchedules(
      { kinds: ['weekday'], dates: ['2026-11-30'], departures: ['06:46'] },
      { kinds: ['saturday', 'weekday'], dates: ['2026-12-01'], departures: ['07:00'] }
    )
    expect(issuesOf(value)).toEqual([`${WHERE}: weekday のダイヤが複数ある`])
  })

  it('オブジェクトでない値は不正', () => {
    expect(issuesOf(null)).toEqual(['データがオブジェクトではない'])
    expect(issuesOf([])).toEqual(['データがオブジェクトではない'])
  })
})
