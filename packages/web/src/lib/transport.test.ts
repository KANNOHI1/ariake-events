import { describe, expect, it } from 'vitest'
import { getDayType, isYearEndPeriod, toMinutes, upcomingDepartures } from './transport'

const HOLIDAYS = { '2026-11-23': '勤労感謝の日', '2027-01-11': '成人の日' }

describe('toMinutes', () => {
  it('"HH:MM" を分に直す', () => {
    expect(toMinutes('00:00')).toBe(0)
    expect(toMinutes('09:05')).toBe(545)
    expect(toMinutes('23:59')).toBe(1439)
  })
})

describe('getDayType', () => {
  it('曜日でダイヤ種別を決める', () => {
    expect(getDayType('2026-11-27', HOLIDAYS)).toBe('weekday') // 金
    expect(getDayType('2026-11-28', HOLIDAYS)).toBe('saturday') // 土
    expect(getDayType('2026-11-29', HOLIDAYS)).toBe('holiday') // 日
  })

  it('平日の祝日は休日ダイヤ', () => {
    expect(getDayType('2026-11-23', HOLIDAYS)).toBe('holiday') // 月・勤労感謝の日
    expect(getDayType('2027-01-11', HOLIDAYS)).toBe('holiday') // 月・成人の日
    expect(getDayType('2026-11-24', HOLIDAYS)).toBe('weekday')
  })

  it('年末年始（12/30〜1/3）は休日ダイヤ', () => {
    expect(getDayType('2026-12-29', HOLIDAYS)).toBe('weekday') // 火
    expect(getDayType('2026-12-30', HOLIDAYS)).toBe('holiday') // 水
    expect(getDayType('2026-12-31', HOLIDAYS)).toBe('holiday')
    expect(getDayType('2027-01-02', HOLIDAYS)).toBe('holiday') // 土でも休日ダイヤ
    expect(getDayType('2027-01-04', HOLIDAYS)).toBe('weekday') // 月
  })

  it('祝日の一覧が無くても曜日で判定できる', () => {
    expect(getDayType('2026-11-29')).toBe('holiday')
    expect(getDayType('2026-11-23')).toBe('weekday')
  })
})

describe('isYearEndPeriod', () => {
  it('12/29〜1/3 を年末年始として扱う（特別ダイヤの注意書きを出す期間）', () => {
    expect(isYearEndPeriod('2026-12-28')).toBe(false)
    expect(isYearEndPeriod('2026-12-29')).toBe(true)
    expect(isYearEndPeriod('2026-12-31')).toBe(true)
    expect(isYearEndPeriod('2027-01-03')).toBe(true)
    expect(isYearEndPeriod('2027-01-04')).toBe(false)
  })
})

describe('upcomingDepartures', () => {
  it('現在時刻以降の便だけを残す（ちょうどの便は含む）', () => {
    expect(upcomingDepartures(['09:01', '14:19', '14:30', '14:34', '23:53'], '14:30').map((departure) => departure.time)).toEqual([
      '14:30',
      '14:34',
      '23:53',
    ])
  })

  it('行き先の付いた便（途中止まりなど）は、行き先を分けて返す', () => {
    expect(upcomingDepartures(['14:30', '14:40 有明一丁目', '14:50 東京ビッグサイト 駅前'], '14:00')).toEqual([
      { time: '14:30', destination: null },
      { time: '14:40', destination: '有明一丁目' },
      { time: '14:50', destination: '東京ビッグサイト 駅前' },
    ])
  })

  it('最終便のあとは空になる', () => {
    expect(upcomingDepartures(['05:57', '23:53'], '23:59')).toEqual([])
  })

  it('読めない便は捨てる（表示を壊さない）', () => {
    expect(upcomingDepartures(['25:00', 'abc', '14:30'], '00:00')).toEqual([{ time: '14:30', destination: null }])
  })
})
