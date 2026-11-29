import { describe, expect, it } from 'vitest'
import { BLEAGUE, CAMPAIGN, CANCELLED, COMIC_CITY, SHOCK, TODAY, makeEvent } from '../test/fixtures'
import { TICKET_PLATFORMS, buildTicketQuery, canSearchTickets, simplifyTitle } from './ticketSearch'

describe('canSearchTickets', () => {
  it('これから開催されるライブ・スポーツにだけ出す', () => {
    expect(canSearchTickets(makeEvent(), TODAY)).toBe(true)
    expect(canSearchTickets(BLEAGUE, TODAY)).toBe(true)
  })

  it('展示会・中止公演・終了した公演・商業施設の催事には出さない', () => {
    expect(canSearchTickets(COMIC_CITY, TODAY)).toBe(false)
    expect(canSearchTickets(CANCELLED, TODAY)).toBe(false)
    expect(canSearchTickets(CAMPAIGN, TODAY)).toBe(false)
    expect(canSearchTickets(makeEvent(), '2026-11-30')).toBe(false) // 11/29 に終了
    expect(canSearchTickets(makeEvent({ facility: 'ariake-garden', category: 'live' }), TODAY)).toBe(false)
  })
})

describe('simplifyTitle', () => {
  it.each([
    ['GLAY ARENA TOUR 2026-2027 “EXOFIRE”', 'GLAY'],
    ['なとり ONE-MAN LIVE TOUR「行進」', 'なとり'],
    ['Saucy Dog ARENA TOUR 2026-2027 NEW GAME＋', 'Saucy Dog'],
    ['Mr.Children Tour 2026 “Saturday in the park”', 'Mr.Children'],
    ['LUNA SEA TOUR 2026 UNENDING JOURNEY -TO RISE-', 'LUNA SEA'],
    ['浦島坂田船〜歌ってみた超祭り！〜', '浦島坂田船'],
    ['GIFT ～Girls Idol Festival Tokyo～', 'GIFT'],
    ['WE ARE FUNKY MONKEY BΛBY’S -20th finale-', 'WE ARE FUNKY MONKEY BΛBY’S -20th finale-'],
    ['Endless SHOCK Memories -CONTINUE-', 'Endless SHOCK Memories -CONTINUE-'],
    ['≠ME GRAND CONCERT', '≠ME GRAND'],
    ['ナポリ10', 'ナポリ10'],
    ['Sammy presents NEW HORIZON FEST 2026', 'NEW HORIZON FEST 2026'],
    ['陣 presents 『CL6th LDH紅白頂上決戦』', 'CL6th LDH紅白頂上決戦'],
    ['KURE 5-56 Presents Rockon Social Club Tour 2026 WARRIORS', 'Rockon Social Club'],
  ])('%s → %s', (title, expected) => {
    expect(simplifyTitle(title)).toBe(expected)
  })

  it('全部が落ちてしまう場合は元のタイトルを返す', () => {
    expect(simplifyTitle('「Adoの歌ってみたツアー2027」')).toBe('「Adoの歌ってみたツアー2027」')
  })
})

describe('buildTicketQuery', () => {
  it('出演者が1組なら、その名前と会場名で探す', () => {
    expect(buildTicketQuery(makeEvent())).toBe('GLAY 有明アリーナ')
    expect(buildTicketQuery(makeEvent({ title: '「Adoの歌ってみたツアー2027」', performers: 'Ado' }))).toBe('Ado 有明アリーナ')
  })

  it('出演者が列挙されている公演は、公演名で探す', () => {
    expect(buildTicketQuery(SHOCK)).toBe('Endless SHOCK Memories -CONTINUE- 東京ガーデンシアター')
  })

  it('出演者欄が別表記の併記・2組までなら、先頭の名前で探す', () => {
    expect(buildTicketQuery(makeEvent({ title: 'CELEBRATION 30+ YEARS', performers: 'SEAL ／ シール', facility: 'tokyo-garden-theater' }))).toBe(
      'SEAL 東京ガーデンシアター'
    )
    expect(buildTicketQuery(makeEvent({ title: 'A2Z 2026', performers: 'AKLO / ZORN' }))).toBe('AKLO 有明アリーナ')
  })

  it('3組以上の列挙は、公演名で探す', () => {
    expect(
      buildTicketQuery(makeEvent({ title: 'AyaFubuMi 1st Live「百花繚乱あやふぶみ」', performers: '白上フブキ、百鬼あやめ、大神ミオ' }))
    ).toBe('AyaFubuMi 有明アリーナ')
    expect(buildTicketQuery(makeEvent({ title: 'チンチロ', performers: '粗品・前田龍二・シモタ・大東翔生' }))).toBe('チンチロ 有明アリーナ')
  })

  it('出演者欄が無い公演は、縮めた公演名で探す', () => {
    expect(buildTicketQuery(makeEvent({ title: 'ナポリ10', performers: null }))).toBe('ナポリ10 有明アリーナ')
  })
})

describe('TICKET_PLATFORMS', () => {
  it('検索語を URL エンコードして各社の検索ページを指す', () => {
    const urls = TICKET_PLATFORMS.map((platform) => platform.buildUrl('GLAY 有明アリーナ'))
    expect(urls).toEqual([
      'https://t.pia.jp/pia/search_all.do?kw=GLAY%20%E6%9C%89%E6%98%8E%E3%82%A2%E3%83%AA%E3%83%BC%E3%83%8A',
      'https://l-tike.com/search/?keyword=GLAY%20%E6%9C%89%E6%98%8E%E3%82%A2%E3%83%AA%E3%83%BC%E3%83%8A',
      'https://eplus.jp/sf/search?keyword=GLAY%20%E6%9C%89%E6%98%8E%E3%82%A2%E3%83%AA%E3%83%BC%E3%83%8A',
    ])
  })
})
