import { describe, expect, it } from 'vitest'
import { splitStatus, splitStatusOf } from '../../src/sources/types'

describe('splitStatus', () => {
  it('印の無いタイトルは開催予定', () => {
    expect(splitStatus('GLAY ARENA TOUR 2026-2027 “EXOFIRE”')).toEqual({
      title: 'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
      status: 'scheduled',
    })
  })

  it('先頭の【公演中止】を状態として読み、タイトルから外す', () => {
    expect(splitStatus('【公演中止】2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN')).toEqual({
      title: '2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN',
      status: 'cancelled',
    })
  })

  it('先頭の【公演延期】を状態として読み、タイトルから外す', () => {
    expect(splitStatus('【公演延期】2026 KARA JAPAN FANMEETING : Hello, KAMILIA!')).toEqual({
      title: '2026 KARA JAPAN FANMEETING : Hello, KAMILIA!',
      status: 'postponed',
    })
  })

  it.each([
    ['【開催中止】第5回 ○○展', 'cancelled', '第5回 ○○展'],
    ['（中止）○○ LIVE', 'cancelled', '○○ LIVE'],
    ['[延期] ○○ TOUR', 'postponed', '○○ TOUR'],
    ['【 公演 中止 】○○', 'cancelled', '○○'],
  ] as const)('%s → %s', (raw, status, title) => {
    expect(splitStatus(raw)).toEqual({ title, status })
  })

  it('末尾に付いた印は状態として読むが、タイトルはそのまま残す', () => {
    expect(splitStatus('○○ LIVE 2026【公演中止】')).toEqual({ title: '○○ LIVE 2026【公演中止】', status: 'cancelled' })
  })

  it('中止と延期の両方があれば中止を優先する', () => {
    expect(splitStatus('【公演延期】【公演中止】○○').status).toBe('cancelled')
  })

  it.each([
    '【一部公演中止】○○ TOUR', // 一部だけの中止: どの日かは分からないので開催予定のまま（印はタイトルに残る）
    '○○ TOUR【振替公演】',
    '○○ TOUR（3/1 延期分）',
    '【延期公演】○○ TOUR', // 延期された公演の「振替開催」を指すことがある
    '雨天中止の場合あり ○○フェス',
    '中止になった計画展',
    '[BE UNIQUE] IN JAPAN',
  ])('%s は開催予定のまま、タイトルも変えない', (raw) => {
    expect(splitStatus(raw)).toEqual({ title: raw, status: 'scheduled' })
  })
})

describe('splitStatusOf', () => {
  it('どの欄に印が付いていても状態として読み、印は外す', () => {
    expect(splitStatusOf('【公演中止】GLAY', 'GLAY ARENA TOUR 2026-2027')).toEqual({
      texts: ['GLAY', 'GLAY ARENA TOUR 2026-2027'],
      status: 'cancelled',
    })
    expect(splitStatusOf('GLAY', '【公演延期】GLAY ARENA TOUR 2026-2027')).toEqual({
      texts: ['GLAY', 'GLAY ARENA TOUR 2026-2027'],
      status: 'postponed',
    })
  })

  it('中止と延期が別々の欄にあれば中止を優先する', () => {
    expect(splitStatusOf('【公演延期】A', '【公演中止】B').status).toBe('cancelled')
  })

  it('印が無ければそのまま返し、空の欄も扱える', () => {
    expect(splitStatusOf('GLAY', '')).toEqual({ texts: ['GLAY', ''], status: 'scheduled' })
  })
})
