import { describe, expect, it } from 'vitest'
import {
  addDays,
  daysInMonth,
  diffDays,
  eachDay,
  formatFullDate,
  formatMonthDay,
  formatRange,
  formatShortDate,
  isISODate,
  makeISODate,
  monthRange,
  shiftMonth,
  tokyoDateOf,
  tokyoTimeOf,
  weekdayOf,
} from '../src/date'

describe('makeISODate / isISODate', () => {
  it('実在する日付だけを受け付ける', () => {
    expect(makeISODate(2026, 11, 29)).toBe('2026-11-29')
    expect(makeISODate(2026, 2, 29)).toBeNull()
    expect(makeISODate(2028, 2, 29)).toBe('2028-02-29')
    expect(makeISODate(2026, 13, 1)).toBeNull()
    expect(makeISODate(2026, 11, 31)).toBeNull()
  })

  it('形式と実在性の両方を検証する', () => {
    expect(isISODate('2026-11-29')).toBe(true)
    expect(isISODate('2026-11-31')).toBe(false)
    expect(isISODate('2026-1-5')).toBe(false)
    expect(isISODate('2026/11/29')).toBe(false)
    expect(isISODate(20261129)).toBe(false)
    expect(isISODate(null)).toBe(false)
  })
})

describe('暦日の計算', () => {
  it('月末・年末をまたいで加減算できる', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('日数差を返す', () => {
    expect(diffDays('2026-11-28', '2026-11-30')).toBe(2)
    expect(diffDays('2026-11-29', '2026-11-29')).toBe(0)
    expect(diffDays('2026-12-01', '2026-11-29')).toBe(-2)
  })

  it('曜日を返す（0=日曜）', () => {
    expect(weekdayOf('2026-11-29')).toBe(0)
    expect(weekdayOf('2026-11-28')).toBe(6)
    expect(weekdayOf('2026-12-01')).toBe(2)
  })

  it('期間内の日を両端含めて列挙する', () => {
    expect(eachDay('2026-11-28', '2026-11-30')).toEqual(['2026-11-28', '2026-11-29', '2026-11-30'])
    expect(eachDay('2026-11-29', '2026-11-29')).toEqual(['2026-11-29'])
    expect(eachDay('2026-11-30', '2026-11-29')).toEqual([])
  })

  it('月の日数と範囲を返す', () => {
    expect(daysInMonth(2026, 2)).toBe(28)
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(monthRange(2026, 11)).toEqual({ start: '2026-11-01', end: '2026-11-30' })
  })

  it('月を年またぎでずらせる', () => {
    expect(shiftMonth(2026, 11, 2)).toEqual({ year: 2027, month: 1 })
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 })
    expect(shiftMonth(2026, 11, -1)).toEqual({ year: 2026, month: 10 })
    expect(shiftMonth(2026, 12, 12)).toEqual({ year: 2027, month: 12 })
  })
})

describe('日本時間への変換', () => {
  it('UTC の深夜でも日本の暦日を返す', () => {
    // UTC 11/28 15:00 = JST 11/29 00:00
    expect(tokyoDateOf(new Date('2026-11-28T15:00:00Z'))).toBe('2026-11-29')
    // UTC 11/28 14:59 = JST 11/28 23:59
    expect(tokyoDateOf(new Date('2026-11-28T14:59:00Z'))).toBe('2026-11-28')
  })

  it('日本時間の時刻を返す', () => {
    expect(tokyoTimeOf(new Date('2026-04-06T05:30:00Z'))).toBe('14:30')
    expect(tokyoTimeOf(new Date('2026-04-06T14:59:00Z'))).toBe('23:59')
    expect(tokyoTimeOf(new Date('2026-04-06T15:00:00Z'))).toBe('00:00')
  })
})

describe('表示用の整形', () => {
  it('日付を日本語で整形する', () => {
    expect(formatMonthDay('2026-11-29')).toBe('11月29日(日)')
    expect(formatFullDate('2026-11-29')).toBe('2026年11月29日(日)')
    expect(formatShortDate('2026-12-05')).toBe('12/5(土)')
  })

  it('期間を整形する', () => {
    expect(formatRange('2026-11-28', '2026-11-30')).toBe('11/28(土)〜11/30(月)')
    expect(formatRange('2026-11-29', '2026-11-29')).toBe('11/29(日)')
  })

  it('基準年と違う年だけ年を付ける', () => {
    expect(formatRange('2026-12-30', '2027-01-03', 2026)).toBe('12/30(水)〜2027/1/3(日)')
    expect(formatRange('2027-01-09', '2027-01-10', 2026)).toBe('2027/1/9(土)〜2027/1/10(日)')
    expect(formatRange('2026-11-28', '2026-11-30', 2026)).toBe('11/28(土)〜11/30(月)')
  })
})
