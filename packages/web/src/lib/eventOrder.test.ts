import { describe, expect, it } from 'vitest'
import { BLEAGUE, CAMPAIGN, CANCELLED, COMIC_CITY, EXPO, SHOCK, TODAY, makeEvent } from '../test/fixtures'
import { buildAgenda, compareByImpact, eventsOn, isAmbient, matchesFilters } from './eventOrder'
import { NO_FILTERS } from './urlState'

const GLAY = makeEvent()
const ALL = [CAMPAIGN, EXPO, CANCELLED, BLEAGUE, COMIC_CITY, SHOCK, GLAY]
const titles = (events: { title: string }[]) => events.map((event) => event.title)

describe('matchesFilters', () => {
  it('施設・カテゴリの両方に合うものだけを通す', () => {
    expect(matchesFilters(GLAY, NO_FILTERS)).toBe(true)
    expect(matchesFilters(GLAY, { facility: 'ariake-arena', category: 'live' })).toBe(true)
    expect(matchesFilters(GLAY, { facility: 'tokyo-big-sight', category: null })).toBe(false)
    expect(matchesFilters(GLAY, { facility: 'ariake-arena', category: 'sports' })).toBe(false)
  })
})

describe('isAmbient', () => {
  it('有明ガーデンの長期キャンペーンだけを「折りたたむ催事」とする', () => {
    expect(isAmbient(CAMPAIGN)).toBe(true)
    expect(isAmbient(GLAY)).toBe(false)
    expect(isAmbient(CANCELLED)).toBe(false) // 中止公演は目立つ場所に出す
    expect(isAmbient(makeEvent({ facility: 'ariake-garden', category: 'live', visitors: 1_500 }))).toBe(false)
  })
})

describe('compareByImpact', () => {
  it('大規模イベントを先に、その中ではライブ → 一般イベントの順。中止公演は最後', () => {
    expect(titles([CANCELLED, COMIC_CITY, SHOCK, GLAY].sort(compareByImpact))).toEqual([
      'GLAY ARENA TOUR 2026-2027 “EXOFIRE”', // ライブ 1.35万
      'Endless SHOCK Memories -CONTINUE-', // ライブ 7,200
      'COMIC CITY 東京153', // 一般イベント 2.4万
      '2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN',
    ])
  })

  it('同時開催の展示会が何件あっても、ライブ・スポーツを下に押しやらない', () => {
    const expos = Array.from({ length: 5 }, (_, i) => makeEvent({ ...EXPO, id: `expo-${i}`, title: `展示会 ${i}` }))
    const sorted = [...expos, BLEAGUE, SHOCK].sort(compareByImpact)
    expect(titles(sorted).slice(0, 2)).toEqual(['Endless SHOCK Memories -CONTINUE-', BLEAGUE.title])
  })

  it('小規模な催事は、カテゴリにかかわらず大規模イベントの後ろ', () => {
    const release = makeEvent({ id: 'r', facility: 'ariake-garden', title: 'リリースイベント', category: 'live', visitors: 1_500 })
    expect(titles([release, EXPO, COMIC_CITY].sort(compareByImpact))).toEqual([
      'COMIC CITY 東京153',
      EXPO.title,
      'リリースイベント',
    ])
  })
})

describe('eventsOn', () => {
  it('その日に開催中のイベントを、主要なものと折りたたむ催事に分ける', () => {
    const { main, ambient } = eventsOn(ALL, TODAY, NO_FILTERS)
    expect(titles(main)).toEqual([
      'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
      'Endless SHOCK Memories -CONTINUE-',
      'COMIC CITY 東京153',
      '2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN',
    ])
    expect(titles(ambient)).toEqual(['有明ガーデンで、みんなで乾杯！'])
  })

  it('複数日開催の2日目・最終日にも出す', () => {
    expect(titles(eventsOn(ALL, '2026-11-30', NO_FILTERS).main)).toEqual(['Endless SHOCK Memories -CONTINUE-'])
    expect(titles(eventsOn(ALL, '2026-12-03', NO_FILTERS).main)).toEqual([EXPO.title])
  })

  it('開催日でない日には出さない', () => {
    expect(eventsOn(ALL, '2026-12-01', NO_FILTERS).main).toEqual([])
    expect(eventsOn(ALL, '2026-12-05', NO_FILTERS).main).toEqual([])
  })

  it('絞り込みを反映する', () => {
    const filtered = eventsOn(ALL, TODAY, { facility: 'tokyo-garden-theater', category: null })
    expect(titles(filtered.main)).toEqual(['Endless SHOCK Memories -CONTINUE-'])
    expect(filtered.ambient).toEqual([])
  })
})

describe('buildAgenda', () => {
  it('各イベントを、期間内で最初に開催される日に1回だけ載せる', () => {
    const agenda = buildAgenda(ALL, '2026-12-01', '2026-12-31', NO_FILTERS)
    expect(agenda.map((day) => [day.date, titles(day.events)])).toEqual([
      ['2026-12-01', ['有明ガーデンで、みんなで乾杯！']], // 11月から続くキャンペーンは初日にまとめる
      ['2026-12-02', [EXPO.title]], // 3日間の展示会は初日に1回だけ
      ['2026-12-06', [BLEAGUE.title]],
    ])
  })

  it('開始日より前から続いているイベントは、開始日に載せる', () => {
    const agenda = buildAgenda(ALL, TODAY, '2026-11-30', NO_FILTERS)
    expect(agenda).toHaveLength(1)
    expect(agenda[0]?.date).toBe(TODAY)
    expect(titles(agenda[0]?.events ?? [])).toEqual([
      'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
      'Endless SHOCK Memories -CONTINUE-',
      'COMIC CITY 東京153',
      '2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN',
      '有明ガーデンで、みんなで乾杯！', // 折りたたむ催事は最後
    ])
  })

  it('飛び石開催は、期間内に残っている最初の開催日に載せる', () => {
    const workshop = makeEvent({
      id: 'w',
      title: 'ワークショップ',
      periods: [
        { start: '2026-12-12', end: '2026-12-13' },
        { start: '2026-12-19', end: '2026-12-25' },
      ],
    })
    expect(buildAgenda([workshop], '2026-12-01', '2026-12-31', NO_FILTERS).map((day) => day.date)).toEqual(['2026-12-12'])
    expect(buildAgenda([workshop], '2026-12-15', '2026-12-31', NO_FILTERS).map((day) => day.date)).toEqual(['2026-12-19'])
  })

  it('期間と重ならないイベント・絞り込みに合わないイベントは載せない', () => {
    expect(buildAgenda(ALL, '2027-03-01', '2027-03-31', NO_FILTERS)).toEqual([])
    expect(buildAgenda(ALL, '2026-12-01', '2026-12-31', { facility: null, category: 'sports' })).toEqual([
      { date: '2026-12-06', events: [BLEAGUE] },
    ])
  })
})
