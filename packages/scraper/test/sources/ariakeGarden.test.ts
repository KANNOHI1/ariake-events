import { describe, expect, it } from 'vitest'
import { ariakeGardenSource, parseGardenPage } from '../../src/sources/ariakeGarden'
import { FIXTURE_TODAY, fixture } from '../helpers'

const page = parseGardenPage(fixture('ariake-garden/list.html'))
const byKey = (key: string) => page.drafts.find((draft) => draft.key === key)

describe('parseGardenPage', () => {
  it('一覧の全カードを読み、公式サイトの件数表示と突き合わせられる', () => {
    expect(page.warnings).toEqual([])
    expect(page.totalCount).toBe(27)
    expect(page.itemCount).toBe(27)
    expect(page.undated).toBe(1) // 「見せてお得」: 期間の無い常設特集
    expect(page.drafts).toHaveLength(26)
  })

  it('今日（11/29）のリリースイベントをライブとして読む', () => {
    expect(byKey('5874')).toMatchObject({
      facility: 'ariake-garden',
      title: '｜リリースイベント｜hakanai 他',
      category: 'live',
      periods: [{ start: '2026-11-29', end: '2026-11-29' }],
      description: null,
      url: 'https://ariake.shopping-sumitomo-rd.com/event/5874/',
    })
  })

  it('飛び石開催を複数の期間として読む', () => {
    expect(byKey('5249')?.periods).toEqual([
      { start: '2026-12-12', end: '2026-12-13' },
      { start: '2026-12-19', end: '2026-12-25' },
    ])
  })

  it('一覧に日付が表示されていなくても data-periods から期間を読む', () => {
    // 「開催期間は詳細をご確認ください」と表示されているカード
    expect(byKey('5080')).toMatchObject({
      title: '有明ガーデンクリスマス2026',
      category: 'kids',
      periods: [{ start: '2026-12-19', end: '2026-12-25' }],
    })
  })

  it('タイトル先頭の更新告知（＜11/29更新＞）を外す', () => {
    expect(byKey('3854')?.title).toBe('家庭料理のテイクアウトサービス「マチルダ」')
    expect(byKey('5242')?.title).toBe('ARIAKE GARDEN BLACK FRIDAY')
  })

  it('ラベルからカテゴリを決める', () => {
    expect(byKey('5693')?.category).toBe('shop') // キャンペーン
    expect(byKey('5781')?.category).toBe('live') // ライブ・スポーツ・物販
    expect(byKey('5682')?.category).toBe('other') // イベント
    expect(byKey('5325')?.category).toBe('kids') // ワークショップ
  })

  it('日本語を含む画像 URL をエンコードして持つ', () => {
    for (const draft of page.drafts) {
      expect(draft.imageUrl).toMatch(/^https:\/\/ariake\.shopping-sumitomo-rd\.com\/wp-content\/uploads\/[\x21-\x7e]+$/)
    }
  })

  it('data-periods が無い場合は <time> の組から期間を読む', () => {
    const html = fixture('ariake-garden/list.html').replace(/ data-periods="[^"]*"/g, '')
    const fallback = parseGardenPage(html)
    expect(fallback.drafts.find((draft) => draft.key === '5874')?.periods).toEqual([{ start: '2026-11-29', end: '2026-11-29' }])
    expect(fallback.drafts.find((draft) => draft.key === '5249')?.periods).toEqual([
      { start: '2026-12-12', end: '2026-12-13' },
      { start: '2026-12-19', end: '2026-12-25' },
    ])
  })
})

describe('ariakeGardenSource.collect', () => {
  it('一覧ページ1回の取得で全件を返す', async () => {
    const requested: string[] = []
    const result = await ariakeGardenSource.collect({
      fetchText: async (url) => {
        requested.push(url)
        return fixture('ariake-garden/list.html')
      },
      today: FIXTURE_TODAY,
      log: () => {},
    })
    expect(requested).toEqual(['https://ariake.shopping-sumitomo-rd.com/event/'])
    expect(result.problems).toEqual([])
    expect(result.drafts).toHaveLength(26)
  })

  it('件数表示とカード数が合わなければ、取得失敗として報告する（ページ送りの追加などを検知）', async () => {
    const html = fixture('ariake-garden/list.html').replace(/全<span>27<\/span>件/, '全<span>40</span>件')
    const result = await ariakeGardenSource.collect({ fetchText: async () => html, today: FIXTURE_TODAY, log: () => {} })
    expect(result.problems).toEqual(['公式サイトの表示は 40 件だが、取得できたのは 27 件'])
  })

  it('旧サイトの構造（カードが見つからない）なら、取得失敗として報告する', async () => {
    const result = await ariakeGardenSource.collect({
      fetchText: async () => '<html><body><a class="card_wrap" href="/ariake/event/detail/1/">旧構造</a></body></html>',
      today: FIXTURE_TODAY,
      log: () => {},
    })
    expect(result.drafts).toEqual([])
    expect(result.problems).toHaveLength(1)
  })
})
