import { describe, expect, it } from 'vitest'
import { computeDayStat, computeDays, estimateVisitors, levelOf } from '../../src/lib/congestion'
import { makeDraft, makeRecord } from '../helpers'

const day = (start: string, end = start) => [{ start, end }]

describe('levelOf', () => {
  it('混雑負荷を4段階に分ける', () => {
    expect(levelOf(0)).toBe(0)
    expect(levelOf(4_999)).toBe(0)
    expect(levelOf(5_000)).toBe(1)
    expect(levelOf(17_999)).toBe(1)
    expect(levelOf(18_000)).toBe(2)
    expect(levelOf(34_999)).toBe(2)
    expect(levelOf(35_000)).toBe(3)
  })
})

describe('estimateVisitors', () => {
  it('アリーナ・ホールは収容人数とカテゴリから見積もる', () => {
    expect(estimateVisitors(makeDraft({ facility: 'ariake-arena', category: 'live' }))).toBe(13_500)
    expect(estimateVisitors(makeDraft({ facility: 'ariake-arena', category: 'sports' }))).toBe(9_000)
    expect(estimateVisitors(makeDraft({ facility: 'toyota-arena-tokyo', category: 'live' }))).toBe(9_000)
    expect(estimateVisitors(makeDraft({ facility: 'toyota-arena-tokyo', category: 'sports' }))).toBe(8_000)
    expect(estimateVisitors(makeDraft({ facility: 'tokyo-garden-theater', category: 'live' }))).toBe(7_200)
    expect(estimateVisitors(makeDraft({ facility: 'ariake-arena', category: 'other' }))).toBe(7_500)
  })

  it('中止・延期になった公演は数えない', () => {
    expect(estimateVisitors(makeDraft({ status: 'cancelled' }))).toBeNull()
    expect(estimateVisitors(makeDraft({ status: 'postponed' }))).toBeNull()
  })

  it('集客イベントではないもの（施設見学など）は数えない', () => {
    expect(estimateVisitors(makeDraft({ facility: 'toyota-arena-tokyo', noCrowd: true }))).toBeNull()
  })

  it('東京ビッグサイトは使用ホール数と入場区分から見積もる', () => {
    const bigSight = (venue: string | null, audience: 'general' | 'business' | 'mixed' | 'closed' | null) =>
      estimateVisitors(makeDraft({ facility: 'tokyo-big-sight', category: 'expo', venue, audience }))
    expect(bigSight('西1-4ホール', 'general')).toBe(24_000)
    expect(bigSight('西1-4ホール', 'business')).toBe(10_000)
    expect(bigSight('東1-3・7ホール', 'mixed')).toBe(14_000)
    expect(bigSight('東7ホール', 'closed')).toBe(500)
    expect(bigSight('東1-8ホール', null)).toBe(20_000) // 入場区分が不明なら商談展として扱う
    expect(bigSight('会議棟', 'business')).toBe(2_000) // ホールが読み取れないとき
    expect(bigSight(null, 'business')).toBe(2_000)
  })

  it('有明ガーデンは短期の催事だけを数え、長期のものや販売会は数えない', () => {
    const garden = (category: 'live' | 'kids' | 'other' | 'shop' | 'sports', start: string, end: string) =>
      estimateVisitors(makeDraft({ facility: 'ariake-garden', category, periods: day(start, end) }))
    expect(garden('live', '2026-11-29', '2026-11-29')).toBe(1_500)
    expect(garden('kids', '2026-12-19', '2026-12-25')).toBe(500) // 7日間
    expect(garden('other', '2026-10-31', '2027-02-28')).toBeNull() // 長期のイルミネーション
    expect(garden('kids', '2026-12-19', '2026-12-27')).toBeNull() // 9日間
    expect(garden('shop', '2026-11-29', '2026-11-29')).toBeNull()
  })

  it('有明ガーデンの飛び石開催は、開催日数の合計で判断する', () => {
    const periods = [
      { start: '2026-12-12', end: '2026-12-13' },
      { start: '2026-12-19', end: '2026-12-25' },
    ]
    expect(estimateVisitors(makeDraft({ facility: 'ariake-garden', category: 'kids', periods }))).toBeNull() // 計9日
  })
})

describe('computeDayStat', () => {
  it('イベントの無い日は null', () => {
    expect(computeDayStat([makeRecord()], '2026-12-02')).toBeNull()
    expect(computeDayStat([], '2026-12-01')).toBeNull()
  })

  it('アリーナ1公演の日は「やや混雑」', () => {
    expect(computeDayStat([makeRecord()], '2026-12-01')).toEqual({
      level: 1,
      visitors: 13_500,
      byFacility: { 'ariake-arena': 13_500 },
    })
  })

  it('施設をまたいで合計する', () => {
    const events = [
      makeRecord({ id: 'a', facility: 'ariake-arena', visitors: 13_500 }),
      makeRecord({ id: 'b', facility: 'tokyo-garden-theater', visitors: 7_200 }),
    ]
    expect(computeDayStat(events, '2026-12-01')).toEqual({
      level: 2,
      visitors: 20_700,
      byFacility: { 'ariake-arena': 13_500, 'tokyo-garden-theater': 7_200 },
    })
  })

  it('1日2公演の日は2回分を数える', () => {
    const shock = makeRecord({
      id: 'tokyo-garden-theater-5807',
      facility: 'tokyo-garden-theater',
      visitors: 7_200,
      periods: day('2026-11-28', '2026-11-30'),
      times: {
        '2026-11-28': '開演 18:00',
        '2026-11-29': '開演 13:00 ／ 開演 19:00',
        '2026-11-30': '開演 13:00',
      },
    })
    expect(computeDayStat([shock], '2026-11-28')?.visitors).toBe(7_200)
    expect(computeDayStat([shock], '2026-11-29')?.visitors).toBe(14_400)
    expect(computeDayStat([shock], '2026-11-30')?.visitors).toBe(7_200)
  })

  it('全日共通の時刻表記でも公演回数を数える', () => {
    const event = makeRecord({ visitors: 13_500, timeNote: '①開場 12:00 / 開演 13:00 ②開場 17:30 / 開演 18:30' })
    expect(computeDayStat([event], '2026-12-01')?.visitors).toBe(27_000)
  })

  it('飛び石開催の谷間の日は数えない', () => {
    const event = makeRecord({
      periods: [
        { start: '2026-12-01', end: '2026-12-01' },
        { start: '2026-12-05', end: '2026-12-05' },
      ],
    })
    expect(computeDayStat([event], '2026-12-03')).toBeNull()
    expect(computeDayStat([event], '2026-12-05')?.visitors).toBe(13_500)
  })

  it('中止公演と、来場者数を見積もらないイベントは数えない', () => {
    const events = [
      makeRecord({ id: 'a', status: 'cancelled', visitors: 13_500 }),
      makeRecord({ id: 'b', facility: 'ariake-garden', category: 'shop', visitors: null }),
    ]
    expect(computeDayStat(events, '2026-12-01')).toBeNull()
  })

  describe('東京ビッグサイトの同時開催', () => {
    const expo = (id: string, venue: string, audience: 'general' | 'business', halls: number) =>
      makeRecord({
        id,
        facility: 'tokyo-big-sight',
        category: 'expo',
        venue,
        audience,
        visitors: halls * (audience === 'general' ? 6_000 : 2_500),
        periods: day('2026-12-02', '2026-12-04'),
      })

    it('同じホールを使う展示会は1回だけ数える', () => {
      const events = [
        expo('a', '西1・2ホール、南1-4ホール', 'business', 6),
        expo('b', '西1・2ホール、南1-4ホール', 'business', 6),
        expo('c', '西1・2ホール、南1-4ホール', 'business', 6),
      ]
      expect(computeDayStat(events, '2026-12-03')).toEqual({
        level: 1, // 15,000人 × 分散係数 0.5 = 7,500
        visitors: 15_000,
        byFacility: { 'tokyo-big-sight': 15_000 },
      })
    })

    it('別のホールを使う展示会は足し合わせる', () => {
      const events = [expo('a', '東1-3ホール', 'business', 3), expo('b', '西1-4ホール', 'business', 4)]
      expect(computeDayStat(events, '2026-12-03')?.visitors).toBe(17_500)
    })

    it('同じホールに一般公開と商談展が重なれば、多い方で数える', () => {
      const events = [expo('a', '西1・2ホール', 'business', 2), expo('b', '西1-4ホール', 'general', 4)]
      expect(computeDayStat(events, '2026-12-03')?.visitors).toBe(24_000)
    })
  })

  it('2026-11-29 の実データ相当は「非常に混雑」になる', () => {
    const date = '2026-11-29'
    const events = [
      makeRecord({ id: 'glay', facility: 'ariake-arena', visitors: 13_500, periods: day('2026-11-28', date) }),
      makeRecord({ id: 'gift', facility: 'toyota-arena-tokyo', visitors: 9_000, periods: day(date) }),
      makeRecord({
        id: 'shock',
        facility: 'tokyo-garden-theater',
        visitors: 7_200,
        periods: day('2026-11-28', '2026-11-30'),
        times: { [date]: '開演 13:00 ／ 開演 19:00' },
      }),
      makeRecord({
        id: 'comic-city',
        facility: 'tokyo-big-sight',
        category: 'fair',
        audience: 'general',
        venue: '西1-4ホール',
        visitors: 24_000,
        periods: day(date),
      }),
      makeRecord({ id: 'release', facility: 'ariake-garden', visitors: 1_500, periods: day(date) }),
    ]
    expect(computeDayStat(events, date)).toEqual({
      level: 3,
      visitors: 62_400,
      byFacility: {
        'ariake-arena': 13_500,
        'toyota-arena-tokyo': 9_000,
        'tokyo-garden-theater': 14_400,
        'tokyo-big-sight': 24_000,
        'ariake-garden': 1_500,
      },
    })
  })
})

describe('computeDays', () => {
  it('来場見込みのある日だけをキーに持つ', () => {
    const events = [makeRecord({ periods: day('2026-12-01', '2026-12-02') })]
    expect(Object.keys(computeDays(events, '2026-11-30', '2026-12-05'))).toEqual(['2026-12-01', '2026-12-02'])
  })
})
