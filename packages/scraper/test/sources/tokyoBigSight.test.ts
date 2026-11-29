import { describe, expect, it } from 'vitest'
import { pageUrl, parseBigSightPage, tokyoBigSightSource } from '../../src/sources/tokyoBigSight'
import { FIXTURE_TODAY, fixture } from '../helpers'

const first = parseBigSightPage(fixture('tokyo-big-sight/page-01.html'))
const last = parseBigSightPage(fixture('tokyo-big-sight/page-17-last.html'))
const empty = parseBigSightPage(fixture('tokyo-big-sight/page-18-empty.html'))

describe('parseBigSightPage', () => {
  it('1ページ分（10件）と「検索結果N件」を読む', () => {
    expect(first.warnings).toEqual([])
    expect(first.totalCount).toBe(168)
    expect(first.itemCount).toBe(10)
    expect(first.drafts).toHaveLength(10)
  })

  it('一般公開イベント（今日の COMIC CITY）を読む', () => {
    expect(first.drafts[0]).toMatchObject({
      facility: 'tokyo-big-sight',
      title: 'COMIC CITY 東京153',
      category: 'fair',
      audience: 'general',
      periods: [{ start: '2026-11-29', end: '2026-11-29' }],
      timeNote: '10:30-15:00',
      venue: '西1-4ホール',
      description: '同人誌即売会',
      imageUrl: 'https://www.bigsight.jp/visitor/event/img/thumbnail/25033101J.jpg',
      url: 'https://www.akaboo.jp/event/item/20205432.html',
    })
  })

  it('商談展を展示会として読み、タイトルにリンクの注記を混ぜない', () => {
    const build = first.drafts[1]
    expect(build).toMatchObject({
      title: '第11回 JAPAN BUILD TOKYO －建築・土木・不動産の先端技術展－',
      category: 'expo',
      audience: 'business',
      periods: [{ start: '2026-12-02', end: '2026-12-04' }],
      venue: '西1・2ホール、南1-4ホール',
    })
    for (const draft of [...first.drafts, ...last.drafts]) {
      expect(draft.title).not.toMatch(/新規タブ/)
      expect(draft.url).toMatch(/^https?:\/\//)
    }
  })

  it('同じ内容からは同じ識別子を作る', () => {
    const again = parseBigSightPage(fixture('tokyo-big-sight/page-01.html'))
    expect(again.drafts.map((draft) => draft.key)).toEqual(first.drafts.map((draft) => draft.key))
    expect(new Set(first.drafts.map((draft) => draft.key)).size).toBe(10)
  })

  it('【開催中止】が付いても、識別子は変わらない（中止前のレコードを置き換えられる）', () => {
    const html = fixture('tokyo-big-sight/page-01.html').replace(/COMIC CITY 東京153/g, '【開催中止】COMIC CITY 東京153')
    const cancelled = parseBigSightPage(html).drafts[0]
    expect(cancelled).toMatchObject({ title: 'COMIC CITY 東京153', status: 'cancelled' })
    expect(cancelled?.key).toBe(first.drafts[0]?.key)
  })

  it('最終ページ（端数）と、その次の空ページを読む', () => {
    expect(last.itemCount).toBe(8)
    expect(last.drafts).toHaveLength(8)
    expect(empty.itemCount).toBe(0)
    expect(empty.drafts).toEqual([])
  })

  it('開催期間を読めない項目は警告にして飛ばす', () => {
    const html = fixture('tokyo-big-sight/page-01.html').replace('2026年11月29日（日）～2026年11月29日（日）', '未定')
    const result = parseBigSightPage(html)
    expect(result.itemCount).toBe(10)
    expect(result.drafts).toHaveLength(9)
    expect(result.warnings).toEqual(['開催期間を読み取れない: COMIC CITY 東京153 (未定)'])
  })
})

describe('tokyoBigSightSource.collect', () => {
  /** N 件を10件ずつ返す偽の公式サイト。ページ番号リンクは5ページ分しか無い実サイトと同じ条件。 */
  const makeSite = (total: number, served = total) => {
    const template = fixture('tokyo-big-sight/page-01.html')
    const article = /<article class="lyt-event-01">[\s\S]*?<\/article>/.exec(template)?.[0] ?? ''
    const requested: string[] = []
    const fetchText = async (url: string): Promise<string> => {
      requested.push(url)
      const page = url === pageUrl(1) ? 1 : Number(new URL(url).searchParams.get('page'))
      const from = (page - 1) * 10
      const count = Math.max(0, Math.min(10, served - from))
      const articles = Array.from({ length: count }, (_, i) => article.replace('COMIC CITY 東京153', `展示会 ${from + i + 1}`))
      return `<html><body><p>検索結果${total}件</p>${articles.join('')}</body></html>`
    }
    return { fetchText, requested }
  }

  it('ページ番号リンクに頼らず、表示件数に達するまで全ページを取得する', async () => {
    const site = makeSite(168)
    const result = await tokyoBigSightSource.collect({ fetchText: site.fetchText, today: FIXTURE_TODAY, log: () => {} })

    expect(site.requested).toHaveLength(17)
    expect(site.requested[0]).toBe('https://www.bigsight.jp/visitor/event/')
    expect(site.requested[16]).toBe('https://www.bigsight.jp/visitor/event/search.php?page=17')
    expect(result.problems).toEqual([])
    expect(result.drafts).toHaveLength(168)
  })

  it('表示件数より少なくしか取得できなければ、取得失敗として報告する', async () => {
    const site = makeSite(168, 50)
    const result = await tokyoBigSightSource.collect({ fetchText: site.fetchText, today: FIXTURE_TODAY, log: () => {} })
    expect(result.problems).toEqual(['公式サイトの表示は 168 件だが、取得できたのは 50 件'])
  })

  it('件数表示を読めなければ、取得失敗として報告する', async () => {
    const result = await tokyoBigSightSource.collect({
      fetchText: async () => '<html><body></body></html>',
      today: FIXTURE_TODAY,
      log: () => {},
    })
    expect(result.problems).toHaveLength(1)
  })
})
