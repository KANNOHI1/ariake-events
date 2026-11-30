import { describe, expect, it } from 'vitest'
import { SHOCK, makeEvent } from '../test/fixtures'
import { agendaTimeLines, dayIndexOf, formatPeriods, formatPeriodsCompact, formatTimestamp, formatVisitors } from './format'

describe('formatVisitors', () => {
  it('1万人未満は桁区切り、1万人以上は「万人」で表す', () => {
    expect(formatVisitors(500)).toBe('約500人')
    expect(formatVisitors(7_200)).toBe('約7,200人')
    expect(formatVisitors(9_900)).toBe('約9,900人')
    expect(formatVisitors(10_000)).toBe('約1万人')
    expect(formatVisitors(13_500)).toBe('約1.4万人')
    expect(formatVisitors(62_900)).toBe('約6.3万人')
    expect(formatVisitors(120_000)).toBe('約12万人')
  })
})

describe('formatTimestamp', () => {
  it('日本時間で表示する', () => {
    expect(formatTimestamp('2026-11-28T21:07:00.000Z')).toBe('11/29 06:07')
    expect(formatTimestamp('2026-12-31T15:00:00.000Z')).toBe('1/1 00:00')
  })
})

describe('formatPeriods', () => {
  it('連続開催は範囲、飛び石開催は「、」区切りで表す', () => {
    expect(formatPeriods(SHOCK, 2026)).toBe('11/28(土)〜11/30(月)')
    expect(
      formatPeriods(
        {
          periods: [
            { start: '2026-12-12', end: '2026-12-13' },
            { start: '2026-12-19', end: '2026-12-25' },
          ],
        },
        2026
      )
    ).toBe('12/12(土)〜12/13(日)、12/19(土)〜12/25(金)')
  })

  it('年が変わる日付には年を付ける', () => {
    expect(formatPeriods({ periods: [{ start: '2027-01-09', end: '2027-01-09' }] }, 2026)).toBe('2027/1/9(土)')
  })
})

describe('formatPeriodsCompact', () => {
  it('曜日を省いた短い表記にする', () => {
    expect(formatPeriodsCompact(SHOCK, 2026)).toBe('11/28〜11/30')
    expect(formatPeriodsCompact({ periods: [{ start: '2026-11-29', end: '2026-11-29' }] }, 2026)).toBe('11/29')
    expect(formatPeriodsCompact({ periods: [{ start: '2026-12-30', end: '2027-01-03' }] }, 2026)).toBe('12/30〜2027/1/3')
  })
})

describe('dayIndexOf', () => {
  it('複数日開催の何日目かを返す', () => {
    expect(dayIndexOf(SHOCK, '2026-11-28')).toBe(1)
    expect(dayIndexOf(SHOCK, '2026-11-29')).toBe(2)
    expect(dayIndexOf(SHOCK, '2026-11-30')).toBe(3)
  })

  it('飛び石開催は開催日だけを数える', () => {
    const workshop = makeEvent({
      periods: [
        { start: '2026-12-12', end: '2026-12-13' },
        { start: '2026-12-19', end: '2026-12-20' },
      ],
    })
    expect(dayIndexOf(workshop, '2026-12-19')).toBe(3)
  })

  it('1日だけの開催・開催日でない日・長期開催では出さない', () => {
    expect(dayIndexOf(makeEvent({ periods: [{ start: '2026-12-01', end: '2026-12-01' }] }), '2026-12-01')).toBeNull()
    expect(dayIndexOf(SHOCK, '2026-12-01')).toBeNull()
    expect(dayIndexOf(makeEvent({ periods: [{ start: '2026-11-20', end: '2027-02-26' }] }), '2026-11-29')).toBeNull()
  })
})

describe('agendaTimeLines', () => {
  it('日によって時刻が違う公演は、日付つきで並べる', () => {
    expect(agendaTimeLines(SHOCK)).toEqual(['11/28 開演 18:00', '11/29 開演 13:00 ／ 開演 19:00', '11/30 開演 13:00'])
  })

  it('全日同じ時刻なら1行にまとめる', () => {
    const event = makeEvent({
      periods: [{ start: '2026-12-15', end: '2026-12-16' }],
      times: { '2026-12-15': '開場18:00 / 開演 19:00', '2026-12-16': '開場18:00 / 開演 19:00' },
    })
    expect(agendaTimeLines(event)).toEqual(['開場18:00 / 開演 19:00'])
  })

  it('1日だけの開催は日付を付けない', () => {
    const event = makeEvent({ periods: [{ start: '2026-12-06', end: '2026-12-06' }], times: { '2026-12-06': 'TIPOFF：17:05' } })
    expect(agendaTimeLines(event)).toEqual(['TIPOFF：17:05'])
  })

  it('一部の日にしか時刻が無ければ、どの日の時刻かが分かるよう日付を付ける', () => {
    const event = makeEvent({ periods: [{ start: '2026-12-05', end: '2026-12-06' }], times: { '2026-12-05': '開演 18:00' } })
    expect(agendaTimeLines(event)).toEqual(['12/5 開演 18:00'])
  })

  it('日付別の時刻が無ければ、全日共通の時刻を返す', () => {
    expect(agendaTimeLines(makeEvent({ times: {}, timeNote: '10:00-17:00' }))).toEqual(['10:00-17:00'])
    expect(agendaTimeLines(makeEvent({ times: {}, timeNote: null }))).toEqual([])
  })

  it('日数が多いときは先頭だけを出し、残りの日数を添える', () => {
    const event = makeEvent({
      periods: [{ start: '2027-01-28', end: '2027-01-31' }],
      times: { '2027-01-28': 'A', '2027-01-29': 'B', '2027-01-30': 'C', '2027-01-31': 'D' },
    })
    expect(agendaTimeLines(event)).toEqual(['1/28 A', '1/29 B', '1/30 C', 'ほか1日'])
  })

  it('開催日でない日付の時刻は無視する', () => {
    const event = makeEvent({ periods: [{ start: '2026-12-06', end: '2026-12-06' }], times: { '2026-12-06': 'X', '2026-12-07': 'Y' } })
    expect(agendaTimeLines(event)).toEqual(['X'])
  })
})
