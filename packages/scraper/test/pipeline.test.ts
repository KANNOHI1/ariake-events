import { describe, expect, it } from 'vitest'
import { FACILITY_IDS, coversDate, parseDataset, type Dataset, type FacilityId } from '@ariake/shared'
import type { FetchText } from '../src/http'
import { runPipeline } from '../src/pipeline'
import { formatReport } from '../src/report'
import type { EventDraft, Source, SourceResult } from '../src/sources'
import { FIXTURE_NOW, FIXTURE_TODAY, fixture, makeDraft, makeRecord } from './helpers'

const unusedFetch: FetchText = async (url) => {
  throw new Error(`unexpected request: ${url}`)
}

/** 決まった結果を返す偽のスクレイパー */
const stubSource = (facility: FacilityId, result: Partial<SourceResult> | Error): Source => ({
  facility,
  collect: async () => {
    if (result instanceof Error) throw result
    return { drafts: [], problems: [], warnings: [], ...result }
  },
})

const draftsFor = (facility: FacilityId, count: number, start = '2026-12-01'): EventDraft[] =>
  Array.from({ length: count }, (_, i) => makeDraft({ facility, key: String(i + 1), title: `${facility} ${i + 1}`, periods: [{ start, end: start }] }))

const healthySources = (overrides: Partial<Record<FacilityId, Source>> = {}): Source[] =>
  FACILITY_IDS.map((facility) => overrides[facility] ?? stubSource(facility, { drafts: draftsFor(facility, 2) }))

const run = (sources: Source[], previous: Dataset | null = null, extra: { acceptDrop?: boolean; sourceTimeoutMs?: number } = {}) =>
  runPipeline({ now: FIXTURE_NOW, fetchText: unusedFetch, previous, sources, ...extra })

describe('runPipeline: 正常系', () => {
  it('全施設の結果をまとめ、スキーマに合ったデータを作る', async () => {
    const { dataset, outcomes, degraded } = await run(healthySources())

    expect(degraded).toBe(false)
    expect(() => parseDataset(JSON.parse(JSON.stringify(dataset)))).not.toThrow()
    expect(dataset.generatedAt).toBe(FIXTURE_NOW.toISOString())
    expect(dataset.events).toHaveLength(10)
    expect(dataset.sources.map((source) => source.facility)).toEqual([...FACILITY_IDS])
    expect(dataset.sources.every((source) => source.ok && source.lastSuccessAt === dataset.generatedAt)).toBe(true)
    expect(outcomes.every((outcome) => outcome.ok && outcome.fetched === 2 && outcome.eventCount === 2)).toBe(true)
  })

  it('祝日と日別の混雑度を付ける', async () => {
    const { dataset } = await run(healthySources())
    expect(dataset.holidays['2027-01-01']).toBe('元日')
    expect(dataset.days['2026-12-01']?.byFacility['ariake-arena']).toBe(27_000) // 2公演分
    expect(dataset.days['2026-12-02']).toBeUndefined()
  })

  it('2回続けて実行しても、イベントの内容は1文字も変わらない（差分に出るのは実際の変化だけ）', async () => {
    const first = await run(healthySources())
    const second = await runPipeline({
      now: new Date('2026-11-30T00:10:00.000Z'),
      fetchText: unusedFetch,
      previous: first.dataset,
      sources: healthySources(),
    })
    expect(second.dataset.events).toEqual(first.dataset.events)
    expect(second.dataset.events.every((event) => event.firstSeenAt === FIXTURE_NOW.toISOString())).toBe(true)
    expect(second.dataset.generatedAt).toBe('2026-11-30T00:10:00.000Z')
  })
})

describe('runPipeline: 施設単位の失敗', () => {
  const previousWith = async (facility: FacilityId, count: number): Promise<Dataset> => {
    const { dataset } = await runPipeline({
      now: new Date('2026-11-28T00:10:00.000Z'),
      fetchText: unusedFetch,
      previous: null,
      sources: healthySources({ [facility]: stubSource(facility, { drafts: draftsFor(facility, count) }) }),
    })
    return dataset
  }

  it('通信エラーの施設は前回のデータを残し、ほかの施設は更新する', async () => {
    const previous = await previousWith('ariake-garden', 12)
    const { dataset, outcomes, degraded } = await run(
      healthySources({ 'ariake-garden': stubSource('ariake-garden', new Error('https://example.com/: HTTP 503')) }),
      previous
    )

    expect(degraded).toBe(true)
    expect(dataset.events.filter((event) => event.facility === 'ariake-garden')).toHaveLength(12)
    const status = dataset.sources.find((source) => source.facility === 'ariake-garden')
    expect(status).toMatchObject({
      ok: false,
      checkedAt: FIXTURE_NOW.toISOString(),
      lastSuccessAt: '2026-11-28T00:10:00.000Z',
      eventCount: 12,
      message: 'https://example.com/: HTTP 503',
    })
    expect(outcomes.filter((outcome) => !outcome.ok).map((outcome) => outcome.facility)).toEqual(['ariake-garden'])
    expect(dataset.sources.filter((source) => source.ok)).toHaveLength(4)
  })

  it('0件しか取得できなかった施設は失敗とみなす（サイト改修で全件消えるのを防ぐ）', async () => {
    const previous = await previousWith('ariake-garden', 12)
    const { dataset } = await run(healthySources({ 'ariake-garden': stubSource('ariake-garden', { drafts: [] }) }), previous)

    expect(dataset.events.filter((event) => event.facility === 'ariake-garden')).toHaveLength(12)
    expect(dataset.sources.find((source) => source.facility === 'ariake-garden')?.message).toMatch(/1件も取得できなかった/)
  })

  it('スクレイパーが「結果を信用できない」と報告した施設は失敗とみなす', async () => {
    const previous = await previousWith('tokyo-big-sight', 12)
    const source = stubSource('tokyo-big-sight', {
      drafts: draftsFor('tokyo-big-sight', 11),
      problems: ['公式サイトの表示は 168 件だが、取得できたのは 50 件'],
    })
    const { dataset } = await run(healthySources({ 'tokyo-big-sight': source }), previous)

    expect(dataset.events.filter((event) => event.facility === 'tokyo-big-sight')).toHaveLength(12)
    expect(dataset.sources.find((source) => source.facility === 'tokyo-big-sight')).toMatchObject({
      ok: false,
      message: '公式サイトの表示は 168 件だが、取得できたのは 50 件',
    })
  })

  it('これから開催のイベントが半分未満に急減したら失敗とみなす', async () => {
    const previous = await previousWith('tokyo-big-sight', 20)
    const shrunk = stubSource('tokyo-big-sight', { drafts: draftsFor('tokyo-big-sight', 9) })
    const { dataset } = await run(healthySources({ 'tokyo-big-sight': shrunk }), previous)

    expect(dataset.events.filter((event) => event.facility === 'tokyo-big-sight')).toHaveLength(20)
    expect(dataset.sources.find((source) => source.facility === 'tokyo-big-sight')?.message).toMatch(/急減した（前回 20 件 → 今回 9 件）/)
  })

  it('急減でも、半分以上残っていれば通常の変化として受け入れる（消えた分は次回まで削除待ち）', async () => {
    const previous = await previousWith('tokyo-big-sight', 20)
    const halved = () => healthySources({ 'tokyo-big-sight': stubSource('tokyo-big-sight', { drafts: draftsFor('tokyo-big-sight', 10) }) })
    const first = await run(halved(), previous)
    const bigSight = (dataset: Dataset) => dataset.events.filter((event) => event.facility === 'tokyo-big-sight')

    expect(first.dataset.sources.find((source) => source.facility === 'tokyo-big-sight')?.ok).toBe(true)
    expect(bigSight(first.dataset)).toHaveLength(20)
    expect(first.dataset.pendingRemoval).toHaveLength(10)

    // 次の取得でも見当たらなければ外れる
    const second = await runPipeline({
      now: new Date('2026-11-30T00:10:00.000Z'),
      fetchText: unusedFetch,
      previous: first.dataset,
      sources: halved(),
    })
    expect(bigSight(second.dataset)).toHaveLength(10)
    expect(second.dataset.pendingRemoval).toEqual([])
  })

  it('1回だけ取得から漏れたイベントは、次の取得で戻れば消えない', async () => {
    const previous = await previousWith('ariake-arena', 12)
    const partial = await run(
      healthySources({ 'ariake-arena': stubSource('ariake-arena', { drafts: draftsFor('ariake-arena', 9) }) }),
      previous
    )
    expect(partial.dataset.events.filter((event) => event.facility === 'ariake-arena')).toHaveLength(12)
    expect(partial.dataset.pendingRemoval).toHaveLength(3)

    const recovered = await runPipeline({
      now: new Date('2026-11-30T00:10:00.000Z'),
      fetchText: unusedFetch,
      previous: partial.dataset,
      sources: healthySources({ 'ariake-arena': stubSource('ariake-arena', { drafts: draftsFor('ariake-arena', 12) }) }),
    })
    expect(recovered.dataset.events.filter((event) => event.facility === 'ariake-arena')).toHaveLength(12)
    expect(recovered.dataset.pendingRemoval).toEqual([])
  })

  it('取得に失敗した施設の削除待ちは、そのまま次回に持ち越す', async () => {
    const previous = await previousWith('ariake-arena', 12)
    const partial = await run(
      healthySources({ 'ariake-arena': stubSource('ariake-arena', { drafts: draftsFor('ariake-arena', 9) }) }),
      previous
    )
    const failed = await runPipeline({
      now: new Date('2026-11-30T00:10:00.000Z'),
      fetchText: unusedFetch,
      previous: partial.dataset,
      sources: healthySources({ 'ariake-arena': stubSource('ariake-arena', new Error('HTTP 503')) }),
    })
    expect(failed.dataset.events.filter((event) => event.facility === 'ariake-arena')).toHaveLength(12)
    expect(failed.dataset.pendingRemoval).toEqual(partial.dataset.pendingRemoval)
  })

  it('acceptDrop を付ければ急減を受け入れる', async () => {
    const previous = await previousWith('tokyo-big-sight', 20)
    const { dataset } = await run(
      healthySources({ 'tokyo-big-sight': stubSource('tokyo-big-sight', { drafts: draftsFor('tokyo-big-sight', 3) }) }),
      previous,
      { acceptDrop: true }
    )
    expect(dataset.sources.find((source) => source.facility === 'tokyo-big-sight')?.ok).toBe(true)
    expect(dataset.events.filter((event) => event.facility === 'tokyo-big-sight')).toHaveLength(3)
    expect(dataset.pendingRemoval).toEqual([]) // 人が確かめたうえでの受け入れなので、猶予なしに外す
  })

  it('応答しない施設はタイムアウトさせ、ほかの施設を待たせない', async () => {
    const hanging: Source = { facility: 'ariake-arena', collect: () => new Promise(() => {}) }
    const { dataset } = await run(healthySources({ 'ariake-arena': hanging }), null, { sourceTimeoutMs: 20 })

    expect(dataset.sources.find((source) => source.facility === 'ariake-arena')).toMatchObject({
      ok: false,
      lastSuccessAt: null,
      eventCount: 0,
    })
    expect(dataset.events).toHaveLength(8)
  })

  it('失敗が続いても、保持期間を過ぎた終了済みイベントは落とす', async () => {
    const previous = await previousWith('ariake-garden', 12)
    previous.events.push(makeRecord({ id: 'ariake-garden-old', facility: 'ariake-garden', periods: [{ start: '2026-10-01', end: '2026-10-01' }] }))
    const { dataset } = await run(healthySources({ 'ariake-garden': stubSource('ariake-garden', new Error('down')) }), previous)
    expect(dataset.events.map((event) => event.id)).not.toContain('ariake-garden-old')
  })

  it('個別項目の警告は、結果を採用したうえで要確認として扱う', async () => {
    const source = stubSource('ariake-arena', { drafts: draftsFor('ariake-arena', 2), warnings: ['開催日を読み取れない (テスト)'] })
    const { dataset, outcomes, degraded } = await run(healthySources({ 'ariake-arena': source }))

    expect(degraded).toBe(true)
    expect(dataset.sources.find((s) => s.facility === 'ariake-arena')?.ok).toBe(true)
    expect(outcomes.find((outcome) => outcome.facility === 'ariake-arena')?.warnings).toEqual(['開催日を読み取れない (テスト)'])
  })

  it('スクレイパーが登録されていない施設は失敗として記録する', async () => {
    const { dataset, degraded } = await run(healthySources().filter((source) => source.facility !== 'toyota-arena-tokyo'))
    expect(degraded).toBe(true)
    expect(dataset.sources.find((source) => source.facility === 'toyota-arena-tokyo')?.ok).toBe(false)
  })
})

describe('formatReport', () => {
  it('施設ごとの件数と、失敗・警告の内容を一覧にする', async () => {
    const report = await run(
      healthySources({
        'ariake-garden': stubSource('ariake-garden', new Error('HTTP 503')),
        'ariake-arena': stubSource('ariake-arena', { drafts: draftsFor('ariake-arena', 2), warnings: ['開催日を読み取れない'] }),
      })
    )
    const text = formatReport(report)

    expect(text).toContain('| 有明ガーデン | 0 | 0 | ❌ 取得失敗（前回データを保持） |')
    expect(text).toContain('| 有明アリーナ | 2 | 2 | ⚠️ 要確認 |')
    expect(text).toContain('| 東京ビッグサイト | 2 | 2 | ✅ 正常 |')
    expect(text).toContain('- **有明ガーデン**: HTTP 503')
    expect(text).toContain('  - 開催日を読み取れない')
    expect(text).not.toContain('すべての施設を正常に取得しました')
  })

  it('全施設が正常ならその旨を書く', async () => {
    expect(formatReport(await run(healthySources()))).toContain('すべての施設を正常に取得しました')
  })
})

describe('runPipeline: 実サイトの写しでの通し確認（2026-11-29 時点）', () => {
  const TGT = 'https://www.shopping-sumitomo-rd.com/tokyo_garden_theater'
  const TGT_DETAILS: Record<string, string> = {
    '5807': 'detail-5807.html',
    '4423': 'detail-4423.html',
    '5815': 'detail-5815.html',
    '5338': 'detail-5338.html',
    '5683': 'detail-5683-private.html',
  }

  const fakeInternet: FetchText = async (url, options) => {
    const { host, pathname, searchParams } = new URL(url)
    if (host === 'ariake.shopping-sumitomo-rd.com') return fixture('ariake-garden/list.html')

    if (host === 'www.shopping-sumitomo-rd.com') {
      if (pathname.endsWith('/api_event/')) {
        return options?.form?.date === '2026-11' ? fixture('tokyo-garden-theater/calendar-2026-11.json') : '{}'
      }
      if (searchParams.has('date')) return fixture('tokyo-garden-theater/list-empty.html')
      const key = /schedule\/(\d+)\//.exec(url)?.[1] ?? ''
      return fixture(`tokyo-garden-theater/${TGT_DETAILS[key] ?? 'detail-4423.html'}`)
    }

    if (host === 'ariake-arena.tokyo') {
      if (pathname === '/event/two/') return fixture('ariake-arena/two.html')
      if (pathname === '/event/three/') return fixture('ariake-arena/three.html')
      return fixture('ariake-arena/current.html')
    }

    if (host === 'www.toyota-arena-tokyo.jp') {
      const month = `${searchParams.get('year')}-${searchParams.get('month')}`
      if (month === '2026-11' || month === '2026-12') return fixture(`toyota-arena-tokyo/${month}.html`)
      return fixture('toyota-arena-tokyo/2027-05-empty.html')
    }

    if (host === 'www.bigsight.jp') {
      // 1ページ目（10件）と最終ページ（8件）だけの、全18件のサイトとして振る舞う
      const page = searchParams.get('page') ?? '1'
      const file = page === '1' ? 'page-01.html' : page === '2' ? 'page-17-last.html' : 'page-18-empty.html'
      return fixture(`tokyo-big-sight/${file}`).replace(/(検索結果(?:<[^>]+>)*)168/, '$118')
    }
    throw new Error(`unexpected request: ${url}`)
  }

  it('5施設すべてを取得し、今日のイベントと混雑度を正しく出す', async () => {
    const { dataset, outcomes, degraded } = await runPipeline({ now: FIXTURE_NOW, fetchText: fakeInternet, previous: null })

    expect(outcomes.map((outcome) => [outcome.facility, outcome.ok, outcome.message])).toEqual(
      FACILITY_IDS.map((facility) => [facility, true, null])
    )
    expect(degraded).toBe(false)

    const today = dataset.events.filter((event) => coversDate(event, FIXTURE_TODAY) && event.visitors !== null)
    expect(today.map((event) => event.title).sort()).toEqual(
      [
        'COMIC CITY 東京153',
        'Endless SHOCK Memories -CONTINUE-',
        'GIFT ～Girls Idol Festival Tokyo～',
        'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
        'ソフトバンクPRイベント',
        '｜リリースイベント｜hakanai 他',
      ].sort()
    )

    expect(dataset.days[FIXTURE_TODAY]).toEqual({
      level: 3,
      visitors: 62_900,
      byFacility: {
        'ariake-garden': 2_000,
        'tokyo-garden-theater': 14_400,
        'ariake-arena': 13_500,
        'toyota-arena-tokyo': 9_000,
        'tokyo-big-sight': 24_000,
      },
    })
  })

  it('設営日・非公開利用・保持期間より古い公演は含めない', async () => {
    const { dataset } = await runPipeline({ now: FIXTURE_NOW, fetchText: fakeInternet, previous: null })
    expect(dataset.events.some((event) => /設営日|PRIVATE/i.test(event.title))).toBe(false)
    // 10/3 の公演（詳細 5338）は 31 日より前に終わっているので落ちる
    expect(dataset.events.map((event) => event.id)).not.toContain('tokyo-garden-theater-5338')
    // 中止公演は載せるが、混雑度には数えない
    const cancelled = dataset.events.filter((event) => event.status === 'cancelled')
    expect(cancelled).toHaveLength(2)
    expect(cancelled.every((event) => event.visitors === null)).toBe(true)
    expect(dataset.days['2026-11-20']?.byFacility['toyota-arena-tokyo']).toBeUndefined()
  })
})
