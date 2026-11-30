import { describe, expect, it } from 'vitest'
import {
  CATEGORY_IDS,
  DatasetFormatError,
  FACILITY_IDS,
  findEventIssues,
  getCategoryLabel,
  getFacility,
  isCategoryId,
  isFacilityId,
  parseDataset,
  type Dataset,
  type EventRecord,
} from '../src/schema'

const NOW = '2026-11-29T00:00:00.000Z'

const makeEvent = (overrides: Partial<EventRecord> = {}): EventRecord => ({
  id: 'tokyo-garden-theater-5807',
  facility: 'tokyo-garden-theater',
  title: 'Endless SHOCK Memories -CONTINUE-',
  performers: '堂本光一',
  category: 'live',
  status: 'scheduled',
  periods: [{ start: '2026-11-28', end: '2026-11-30' }],
  times: { '2026-11-29': '開演 13:00 ／ 開演 19:00' },
  timeNote: null,
  venue: null,
  audience: null,
  description: null,
  imageUrl: 'https://example.com/a.jpg',
  url: 'https://example.com/5807/',
  visitors: 7200,
  firstSeenAt: NOW,
  ...overrides,
})

const makeDataset = (overrides: Partial<Dataset> = {}): Dataset => ({
  schemaVersion: 2,
  generatedAt: NOW,
  sources: FACILITY_IDS.map((facility) => ({
    facility,
    ok: true,
    checkedAt: NOW,
    lastSuccessAt: NOW,
    eventCount: 1,
    message: null,
  })),
  holidays: { '2026-11-23': '勤労感謝の日' },
  days: { '2026-11-29': { level: 3, visitors: 59000, byFacility: { 'tokyo-garden-theater': 14400 } } },
  events: [makeEvent()],
  pendingRemoval: [],
  ...overrides,
})

describe('施設・カテゴリの定義', () => {
  it('5施設が登録されている', () => {
    expect(FACILITY_IDS).toEqual([
      'ariake-garden',
      'tokyo-garden-theater',
      'ariake-arena',
      'toyota-arena-tokyo',
      'tokyo-big-sight',
    ])
    expect(getFacility('tokyo-garden-theater').name).toBe('東京ガーデンシアター')
    expect(isFacilityId('ariake-arena')).toBe(true)
    expect(isFacilityId('有明アリーナ')).toBe(false)
  })

  it('カテゴリにラベルがある', () => {
    expect(CATEGORY_IDS).toContain('live')
    expect(getCategoryLabel('live')).toBe('ライブ・公演')
    expect(isCategoryId('music')).toBe(false)
  })
})

describe('findEventIssues', () => {
  it('正しいイベントには問題を出さない', () => {
    expect(findEventIssues(makeEvent())).toEqual([])
  })

  it.each([
    ['title が空', { title: ' ' }],
    ['facility が不正', { facility: '有明アリーナ' as never }],
    ['category が不正', { category: 'music' as never }],
    ['periods が空', { periods: [] }],
    ['存在しない日付', { periods: [{ start: '2026-11-31', end: '2026-12-01' }] }],
    ['開始が終了より後', { periods: [{ start: '2026-12-02', end: '2026-12-01' }] }],
    [
      '期間が重なっている',
      {
        periods: [
          { start: '2026-12-01', end: '2026-12-05' },
          { start: '2026-12-05', end: '2026-12-06' },
        ],
      },
    ],
    ['times の日付が不正', { times: { '11/29': '開演 13:00' } }],
    ['url が http でない', { url: '/schedule/5807/' }],
    ['imageUrl が相対パス', { imageUrl: '/img/a.jpg' }],
    ['visitors が負', { visitors: -1 }],
    ['status が不正', { status: 'unknown' as never }],
  ])('%s を検出する', (_label, overrides) => {
    expect(findEventIssues(makeEvent(overrides as Partial<EventRecord>)).length).toBeGreaterThan(0)
  })
})

describe('parseDataset', () => {
  it('正しいデータをそのまま返す', () => {
    const dataset = makeDataset()
    expect(parseDataset(JSON.parse(JSON.stringify(dataset)))).toEqual(dataset)
  })

  it('旧形式（配列）を拒否する', () => {
    expect(() => parseDataset([])).toThrow(DatasetFormatError)
  })

  it('スキーマのバージョン違いを拒否する', () => {
    expect(() => parseDataset({ ...makeDataset(), schemaVersion: 1 })).toThrow(/schemaVersion/)
  })

  it('施設の取得状況が欠けていれば拒否する', () => {
    const dataset = makeDataset()
    dataset.sources = dataset.sources.filter((s) => s.facility !== 'ariake-garden')
    expect(() => parseDataset(dataset)).toThrow(/ariake-garden/)
  })

  it('id の重複を拒否する', () => {
    expect(() => parseDataset(makeDataset({ events: [makeEvent(), makeEvent()] }))).toThrow(/重複/)
  })

  it('不正なイベントを含むデータを拒否し、どのイベントかを示す', () => {
    expect(() => parseDataset(makeDataset({ events: [makeEvent({ title: '' })] }))).toThrow(
      /tokyo-garden-theater-5807.*title/s
    )
  })

  it('施設の取得状況が重複していれば拒否する', () => {
    const dataset = makeDataset()
    dataset.sources = [...dataset.sources, { ...(dataset.sources[0] as (typeof dataset.sources)[number]) }]
    expect(() => parseDataset(dataset)).toThrow(/重複/)
  })

  it('日時が ISO 8601 形式でなければ拒否する（"1" のような値を通さない）', () => {
    expect(() => parseDataset(makeDataset({ generatedAt: '1' }))).toThrow(/generatedAt/)
    expect(() => parseDataset(makeDataset({ generatedAt: '2026-11-29' }))).toThrow(/generatedAt/)
    expect(() => parseDataset(makeDataset({ generatedAt: '2026-11-29T09:00:00+09:00' }))).not.toThrow()
    expect(() => parseDataset(makeDataset({ events: [makeEvent({ firstSeenAt: 'yesterday' })] }))).toThrow(/firstSeenAt/)
  })

  it('削除待ちの id は、events に存在するものだけを認める', () => {
    expect(() => parseDataset(makeDataset({ pendingRemoval: ['tokyo-garden-theater-5807'] }))).not.toThrow()
    expect(() => parseDataset(makeDataset({ pendingRemoval: ['unknown-id'] }))).toThrow(/pendingRemoval/)
    expect(() => parseDataset({ ...makeDataset(), pendingRemoval: undefined })).toThrow(/pendingRemoval/)
  })

  it('混雑度の値が範囲外なら拒否する', () => {
    const dataset = makeDataset({
      days: { '2026-11-29': { level: 4 as never, visitors: 1, byFacility: {} } },
    })
    expect(() => parseDataset(dataset)).toThrow(/days/)
  })
})
