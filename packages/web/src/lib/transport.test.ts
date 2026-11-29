import { describe, expect, it } from 'vitest'
import { filterUpcoming, getDayType, getSchedule, isYearEndPeriod, toMinutes } from './transport'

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

describe('getSchedule', () => {
  const direction = { label: 'a', weekday: ['08:00'], saturday: ['09:00'], holiday: ['10:00'] }

  it('ダイヤ種別に合う時刻表を返す', () => {
    expect(getSchedule(direction, 'weekday')).toEqual(['08:00'])
    expect(getSchedule(direction, 'saturday')).toEqual(['09:00'])
    expect(getSchedule(direction, 'holiday')).toEqual(['10:00'])
  })
})

describe('filterUpcoming', () => {
  it('現在時刻以降の便だけを残す（ちょうどの便は含む）', () => {
    expect(filterUpcoming(['09:01', '14:19', '14:30', '14:34', '23:53'], '14:30')).toEqual(['14:30', '14:34', '23:53'])
  })

  it('終電後は空になる', () => {
    expect(filterUpcoming(['05:57', '23:53'], '23:59')).toEqual([])
  })
})
