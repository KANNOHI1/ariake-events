import { describe, expect, it } from 'vitest'
import {
  coversDate,
  datesToPeriods,
  firstDateOf,
  lastDateOf,
  nextDateOnOrAfter,
  normalizePeriods,
  overlapsRange,
  timeTextOn,
  totalDaysOf,
} from '../src/events'

describe('normalizePeriods', () => {
  it('昇順に並べ、重なりと隣接をまとめる', () => {
    expect(
      normalizePeriods([
        { start: '2026-12-19', end: '2026-12-25' },
        { start: '2026-12-12', end: '2026-12-13' },
        { start: '2026-12-14', end: '2026-12-15' },
        { start: '2026-12-20', end: '2026-12-22' },
      ])
    ).toEqual([
      { start: '2026-12-12', end: '2026-12-15' },
      { start: '2026-12-19', end: '2026-12-25' },
    ])
  })

  it('開始が終了より後の期間は捨てる', () => {
    expect(normalizePeriods([{ start: '2026-12-02', end: '2026-12-01' }])).toEqual([])
  })

  it('入力を書き換えない', () => {
    const input = [
      { start: '2026-12-01', end: '2026-12-01' },
      { start: '2026-12-02', end: '2026-12-02' },
    ]
    normalizePeriods(input)
    expect(input[0]).toEqual({ start: '2026-12-01', end: '2026-12-01' })
  })
})

describe('datesToPeriods', () => {
  it('連続する日をまとめ、飛び石は分ける', () => {
    expect(datesToPeriods(['2026-11-30', '2026-11-28', '2026-11-29', '2026-12-05', '2026-11-29'])).toEqual([
      { start: '2026-11-28', end: '2026-11-30' },
      { start: '2026-12-05', end: '2026-12-05' },
    ])
  })
})

describe('開催日の判定', () => {
  const event = {
    periods: [
      { start: '2026-12-12', end: '2026-12-13' },
      { start: '2026-12-19', end: '2026-12-25' },
    ],
  }

  it('最初と最後の開催日を返す', () => {
    expect(firstDateOf(event)).toBe('2026-12-12')
    expect(lastDateOf(event)).toBe('2026-12-25')
  })

  it('飛び石の谷間は開催日に含めない', () => {
    expect(coversDate(event, '2026-12-13')).toBe(true)
    expect(coversDate(event, '2026-12-16')).toBe(false)
    expect(coversDate(event, '2026-12-19')).toBe(true)
    expect(coversDate(event, '2026-12-26')).toBe(false)
  })

  it('範囲との重なりを判定する', () => {
    expect(overlapsRange(event, '2026-12-14', '2026-12-18')).toBe(false)
    expect(overlapsRange(event, '2026-12-01', '2026-12-12')).toBe(true)
    expect(overlapsRange(event, '2026-12-25', '2026-12-31')).toBe(true)
    expect(overlapsRange(event, '2026-12-26', '2026-12-31')).toBe(false)
  })

  it('開催日数を数える', () => {
    expect(totalDaysOf(event)).toBe(9)
  })

  it('指定日以降で最初の開催日を返す', () => {
    expect(nextDateOnOrAfter(event, '2026-12-01')).toBe('2026-12-12')
    expect(nextDateOnOrAfter(event, '2026-12-13')).toBe('2026-12-13')
    expect(nextDateOnOrAfter(event, '2026-12-14')).toBe('2026-12-19')
    expect(nextDateOnOrAfter(event, '2026-12-26')).toBeNull()
  })
})

describe('timeTextOn', () => {
  it('日付別の表記を優先し、無ければ全日共通の表記を返す', () => {
    const event = { times: { '2026-11-29': '開演 13:00 ／ 開演 19:00' }, timeNote: '10:00-17:00' }
    expect(timeTextOn(event, '2026-11-29')).toBe('開演 13:00 ／ 開演 19:00')
    expect(timeTextOn(event, '2026-11-30')).toBe('10:00-17:00')
    expect(timeTextOn({ times: {}, timeNote: null }, '2026-11-30')).toBeNull()
  })
})
