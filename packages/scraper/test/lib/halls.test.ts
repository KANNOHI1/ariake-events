import { describe, expect, it } from 'vitest'
import { parseHalls } from '../../src/lib/halls'

describe('parseHalls', () => {
  it.each([
    ['西1-4ホール', ['西1', '西2', '西3', '西4']],
    ['東7ホール', ['東7']],
    ['西1・2ホール', ['西1', '西2']],
    ['西1・2・4ホール', ['西1', '西2', '西4']],
    ['東1-3・7・8ホール', ['東1', '東2', '東3', '東7', '東8']],
    ['西1・2ホール、南1-4ホール', ['西1', '西2', '南1', '南2', '南3', '南4']],
    ['東4・5ホール、西3ホール', ['東4', '東5', '西3']],
    ['東1-3・7・8ホール、西1-4ホール', ['東1', '東2', '東3', '東7', '東8', '西1', '西2', '西3', '西4']],
  ])('%s', (venue, expected) => {
    expect(parseHalls(venue)).toEqual(expected)
  })

  it('全館利用を16ホールに展開する', () => {
    expect(parseHalls('東1-8ホール、西1-4ホール、南1-4ホール')).toHaveLength(16)
  })

  it('全角数字や波ダッシュの表記ゆれを吸収する', () => {
    expect(parseHalls('東１〜３ホール')).toEqual(['東1', '東2', '東3'])
    expect(parseHalls('西 1 - 2 ホール')).toEqual(['西1', '西2'])
  })

  it('存在しないホール番号やホール以外の施設は無視する', () => {
    expect(parseHalls('西1-9ホール')).toEqual(['西1', '西2', '西3', '西4'])
    expect(parseHalls('会議棟1階レセプションホール')).toEqual([])
    expect(parseHalls('')).toEqual([])
    expect(parseHalls(null)).toEqual([])
  })
})
