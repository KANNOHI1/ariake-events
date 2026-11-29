import { FACILITY_IDS, type Dataset, type EventRecord } from '@ariake/shared'

/** テストの「今日」: 2026-11-29（日）。日本時間の 14:30。 */
export const TODAY = '2026-11-29'
export const NOW = new Date('2026-11-29T05:30:00.000Z')

export const makeEvent = (overrides: Partial<EventRecord> = {}): EventRecord => ({
  id: 'ariake-arena-334',
  facility: 'ariake-arena',
  title: 'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
  performers: 'GLAY',
  category: 'live',
  status: 'scheduled',
  periods: [{ start: '2026-11-28', end: '2026-11-29' }],
  times: { '2026-11-28': '開場 16:00 / 開演 17:00', '2026-11-29': '開場 15:00 / 開演 16:00' },
  timeNote: null,
  venue: null,
  audience: null,
  description: null,
  imageUrl: null,
  url: 'https://www.glay.co.jp/feature/arenatour2026_27',
  visitors: 13_500,
  firstSeenAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
})

export const SHOCK = makeEvent({
  id: 'tokyo-garden-theater-5807',
  facility: 'tokyo-garden-theater',
  title: 'Endless SHOCK Memories -CONTINUE-',
  performers: '堂本光一 佐藤勝利（timelesz） ふぉ～ゆ～（福田悠太・辰巳雄大・越岡裕貴・松崎祐介） 他',
  periods: [{ start: '2026-11-28', end: '2026-11-30' }],
  times: { '2026-11-28': '開演 18:00', '2026-11-29': '開演 13:00 ／ 開演 19:00', '2026-11-30': '開演 13:00' },
  imageUrl: 'https://www.shopping-sumitomo-rd.com/tokyo_garden_theater/wp-content/uploads/shock.jpg',
  url: 'https://www.shopping-sumitomo-rd.com/tokyo_garden_theater/schedule/5807/',
  visitors: 7_200,
})

export const COMIC_CITY = makeEvent({
  id: 'tokyo-big-sight-1910594e5eb6',
  facility: 'tokyo-big-sight',
  title: 'COMIC CITY 東京153',
  performers: null,
  category: 'fair',
  periods: [{ start: '2026-11-29', end: '2026-11-29' }],
  times: {},
  timeNote: '10:30-15:00',
  venue: '西1-4ホール',
  audience: 'general',
  description: '同人誌即売会',
  url: 'https://www.akaboo.jp/event/item/20205432.html',
  visitors: 24_000,
})

export const BLEAGUE = makeEvent({
  id: 'toyota-arena-tokyo-kvktmipbpi_g',
  facility: 'toyota-arena-tokyo',
  title: 'りそなグループ B.LEAGUE 2026-27 東京サンロッカーズ vs シーホース三河',
  performers: null,
  category: 'sports',
  periods: [{ start: '2026-12-06', end: '2026-12-06' }],
  times: { '2026-12-06': 'TIPOFF：17:05' },
  venue: 'MAIN ARENA',
  url: 'https://www.toyota-arena-tokyo.jp/events/kvktmipbpi_g/',
  visitors: 8_000,
})

export const CANCELLED = makeEvent({
  id: 'toyota-arena-tokyo-6c6gu5i1zkph',
  facility: 'toyota-arena-tokyo',
  title: '2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN',
  performers: 'P1Harmony',
  status: 'cancelled',
  periods: [{ start: '2026-11-29', end: '2026-11-29' }],
  times: { '2026-11-29': 'OPEN 18:00 / START 19:00' },
  url: 'https://www.toyota-arena-tokyo.jp/events/6c6gu5i1zkph/',
  visitors: null,
})

/** 有明ガーデンの長期キャンペーン（人出に影響しない催事） */
export const CAMPAIGN = makeEvent({
  id: 'ariake-garden-5693',
  facility: 'ariake-garden',
  title: '有明ガーデンで、みんなで乾杯！',
  performers: null,
  category: 'shop',
  periods: [{ start: '2026-11-20', end: '2027-02-26' }],
  times: {},
  description: 'キャンペーン',
  url: 'https://ariake.shopping-sumitomo-rd.com/event/5693/',
  visitors: null,
})

export const EXPO = makeEvent({
  id: 'tokyo-big-sight-98f7040df8e5',
  facility: 'tokyo-big-sight',
  title: '第11回 JAPAN BUILD TOKYO －建築・土木・不動産の先端技術展－',
  performers: null,
  category: 'expo',
  periods: [{ start: '2026-12-02', end: '2026-12-04' }],
  times: {},
  timeNote: '10:00-17:00',
  venue: '西1・2ホール、南1-4ホール',
  audience: 'business',
  description: '日本最大級！建築・建設・不動産業界の専門展示会',
  url: 'https://www.japan-build.jp/tokyo/ja-jp.html',
  visitors: 15_000,
})

export const makeDataset = (overrides: Partial<Dataset> = {}): Dataset => ({
  schemaVersion: 2,
  generatedAt: '2026-11-28T21:07:00.000Z', // 日本時間 11/29 06:07
  sources: FACILITY_IDS.map((facility) => ({
    facility,
    ok: true,
    checkedAt: '2026-11-28T21:07:00.000Z',
    lastSuccessAt: '2026-11-28T21:07:00.000Z',
    eventCount: 1,
    message: null,
  })),
  holidays: { '2026-11-23': '勤労感謝の日', '2027-01-01': '元日' },
  days: {
    '2026-11-28': { level: 2, visitors: 30_200, byFacility: { 'ariake-arena': 13_500, 'tokyo-garden-theater': 7_200 } },
    '2026-11-29': {
      level: 3,
      visitors: 62_900,
      byFacility: {
        'ariake-arena': 13_500,
        'tokyo-garden-theater': 14_400,
        'toyota-arena-tokyo': 9_000,
        'tokyo-big-sight': 24_000,
        'ariake-garden': 2_000,
      },
    },
    '2026-11-30': { level: 1, visitors: 7_200, byFacility: { 'tokyo-garden-theater': 7_200 } },
    '2026-12-03': { level: 1, visitors: 15_000, byFacility: { 'tokyo-big-sight': 15_000 } },
    '2026-12-06': { level: 1, visitors: 8_000, byFacility: { 'toyota-arena-tokyo': 8_000 } },
  },
  events: [makeEvent(), SHOCK, COMIC_CITY, BLEAGUE, CANCELLED, CAMPAIGN, EXPO],
  pendingRemoval: [],
  ...overrides,
})
