import { describe, expect, it } from 'vitest'
import { RETENTION_DAYS, eventIdOf, mergeFacility, sortEvents, toRecord } from '../../src/lib/merge'
import { makeDraft, makeRecord } from '../helpers'

const NOW = '2026-11-29T00:10:00.000Z'
const TODAY = '2026-11-29'
const day = (start: string, end = start) => [{ start, end }]

const merge = (previous: Parameters<typeof mergeFacility>[0]['previous'], drafts: Parameters<typeof mergeFacility>[0]['drafts']) =>
  mergeFacility({ previous, drafts, now: NOW, today: TODAY })

describe('toRecord', () => {
  it('施設IDと識別子から id を作り、来場者数を見積もる', () => {
    const record = toRecord(makeDraft({ facility: 'tokyo-garden-theater', key: '5807' }), undefined, NOW)
    expect(record.id).toBe('tokyo-garden-theater-5807')
    expect(record.visitors).toBe(7_200)
    expect(record.firstSeenAt).toBe(NOW)
    expect(record).not.toHaveProperty('key')
    expect(record).not.toHaveProperty('noCrowd')
  })

  it('既知のイベントは初出日時を引き継ぐ', () => {
    const previous = makeRecord({ firstSeenAt: '2026-10-01T00:00:00.000Z' })
    const record = toRecord(makeDraft(), previous, NOW)
    expect(record.firstSeenAt).toBe('2026-10-01T00:00:00.000Z')
  })
})

describe('mergeFacility', () => {
  it('取得できたイベントは最新の内容で更新する', () => {
    const previous = [makeRecord({ title: '旧タイトル', times: {} })]
    const drafts = [makeDraft({ title: '新タイトル', times: { '2026-12-01': '開場 17:00 / 開演 18:00' } })]
    const { events } = merge(previous, drafts)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ title: '新タイトル', times: { '2026-12-01': '開場 17:00 / 開演 18:00' } })
  })

  it('公式サイトの一覧から消えても、開催中のイベントは残す', () => {
    // 11/28〜11/30 の公演が、2日目（11/29）の一覧から消えた
    const ongoing = makeRecord({ id: eventIdOf('tokyo-garden-theater', '5807'), periods: day('2026-11-28', '2026-11-30') })
    const { events } = merge([ongoing], [makeDraft({ key: '9' })])
    expect(events.map((event) => event.id)).toContain('tokyo-garden-theater-5807')
  })

  it('当日開催のイベントも、一覧から消えても残す', () => {
    const today = makeRecord({ id: 'ariake-arena-today', periods: day(TODAY) })
    expect(merge([today], [makeDraft({ key: '9' })]).events.map((event) => event.id)).toContain('ariake-arena-today')
  })

  describe('これから開催のイベントが一覧から消えたとき', () => {
    const future = makeRecord({ id: 'ariake-arena-future', periods: day('2026-12-10') })
    const other = makeDraft({ key: '9' })

    it('1回目は残して「削除待ち」にする（一時的な取得漏れで消さないため）', () => {
      const result = merge([future], [other])
      expect(result.events.map((event) => event.id)).toContain('ariake-arena-future')
      expect(result.pendingRemoval).toEqual(['ariake-arena-future'])
    })

    it('2回続けて見当たらなければ外す（取り下げ）', () => {
      const result = mergeFacility({
        previous: [future],
        previousPending: new Set(['ariake-arena-future']),
        drafts: [other],
        now: NOW,
        today: TODAY,
      })
      expect(result.events.map((event) => event.id)).not.toContain('ariake-arena-future')
      expect(result.pendingRemoval).toEqual([])
    })

    it('次の取得で再び掲載されていれば、削除待ちを解除する', () => {
      const result = mergeFacility({
        previous: [future],
        previousPending: new Set(['ariake-arena-future']),
        drafts: [other, makeDraft({ key: 'future', periods: day('2026-12-10') })],
        now: NOW,
        today: TODAY,
      })
      expect(result.events.map((event) => event.id)).toContain('ariake-arena-future')
      expect(result.pendingRemoval).toEqual([])
    })

    it('removeMissingNow を付ければ、猶予なしに外す', () => {
      const result = mergeFacility({ previous: [future], drafts: [other], now: NOW, today: TODAY, removeMissingNow: true })
      expect(result.events.map((event) => event.id)).not.toContain('ariake-arena-future')
    })

    it('開始前から見当たらなかった公演は、開催日になっても外す（直前に取り下げられた公演を当日に出さない）', () => {
      const tomorrow = makeRecord({ id: 'ariake-arena-tomorrow', periods: day('2026-11-30') })
      const result = mergeFacility({
        previous: [tomorrow],
        previousPending: new Set(['ariake-arena-tomorrow']),
        drafts: [other],
        now: '2026-11-29T21:07:00.000Z',
        today: '2026-11-30',
      })
      expect(result.events.map((event) => event.id)).not.toContain('ariake-arena-tomorrow')
    })
  })

  describe('開催中のイベントが一覧から消えたとき', () => {
    it('残り7日以内なら、そのまま残す（削除待ちにもしない）', () => {
      const show = makeRecord({ id: 'show', periods: day('2026-11-28', '2026-12-06') }) // 残り7日
      const result = merge([show], [makeDraft({ key: '9' })])
      expect(result.events.map((event) => event.id)).toContain('show')
      expect(result.pendingRemoval).toEqual([])
    })

    it('まだ長く続く催事なら取り下げとみなし、削除待ちを経て外す', () => {
      const campaign = makeRecord({ id: 'campaign', facility: 'ariake-garden', periods: day('2026-05-16', '2027-11-28') })
      const first = merge([campaign], [makeDraft({ key: '9' })])
      expect(first.events.map((event) => event.id)).toContain('campaign')
      expect(first.pendingRemoval).toEqual(['campaign'])

      const second = mergeFacility({
        previous: first.events,
        previousPending: new Set(first.pendingRemoval),
        drafts: [makeDraft({ key: '9' })],
        now: NOW,
        today: TODAY,
      })
      expect(second.events.map((event) => event.id)).not.toContain('campaign')
    })
  })

  it('終了したイベントは保持期間のあいだ残し、過ぎたら外す', () => {
    const recent = makeRecord({ id: 'recent', periods: day('2026-11-20') })
    const edge = makeRecord({ id: 'edge', periods: day('2026-10-29') }) // ちょうど31日前
    const old = makeRecord({ id: 'old', periods: day('2026-10-28') })
    const ids = merge([recent, edge, old], [makeDraft({ key: '9' })]).events.map((event) => event.id)
    expect(RETENTION_DAYS).toBe(31)
    expect(ids).toContain('recent')
    expect(ids).toContain('edge')
    expect(ids).not.toContain('old')
  })

  it('取得結果に保持期間より古いイベントが含まれていても持ち込まない', () => {
    const drafts = [makeDraft({ key: 'old', periods: day('2026-10-01') }), makeDraft({ key: 'new' })]
    expect(merge([], drafts).events.map((event) => event.id)).toEqual(['ariake-arena-new'])
  })

  it('飛び石開催は、最後の開催日が近ければ開催中として残す', () => {
    const workshop = makeRecord({
      id: 'ariake-garden-5249',
      facility: 'ariake-garden',
      periods: [
        { start: '2026-11-21', end: '2026-11-22' },
        { start: '2026-12-05', end: '2026-12-06' },
      ],
    })
    expect(merge([workshop], [makeDraft({ key: '9' })]).events.map((event) => event.id)).toContain('ariake-garden-5249')
  })

  it('同じ識別子が重複していたら最初の1件だけ採用する', () => {
    const drafts = [makeDraft({ title: '1つ目' }), makeDraft({ title: '2つ目' })]
    const { events } = merge([], drafts)
    expect(events).toHaveLength(1)
    expect(events[0]?.title).toBe('1つ目')
  })

  it('スキーマに合わないイベントは除外して報告する', () => {
    const drafts = [makeDraft({ key: 'bad', title: '', url: 'not-a-url' }), makeDraft({ key: 'good' })]
    const { events, rejected } = merge([], drafts)
    expect(events.map((event) => event.id)).toEqual(['ariake-arena-good'])
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toMatch(/ariake-arena-bad/)
  })
})

describe('sortEvents', () => {
  it('開催日 → 施設 → タイトルの順に並べ、入力は書き換えない', () => {
    const input = [
      makeRecord({ id: 'c', periods: day('2026-12-02'), title: 'A' }),
      makeRecord({ id: 'b', periods: day('2026-12-01'), facility: 'tokyo-big-sight', title: 'B' }),
      makeRecord({ id: 'a', periods: day('2026-12-01'), facility: 'ariake-arena', title: 'Z' }),
    ]
    expect(sortEvents(input).map((event) => event.id)).toEqual(['a', 'b', 'c'])
    expect(input.map((event) => event.id)).toEqual(['c', 'b', 'a'])
  })
})
