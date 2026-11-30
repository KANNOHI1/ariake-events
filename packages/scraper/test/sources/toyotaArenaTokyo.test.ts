import { describe, expect, it } from 'vitest'
import { monthUrl, parseToyotaPage, toyotaArenaTokyoSource } from '../../src/sources/toyotaArenaTokyo'
import { FIXTURE_TODAY, fixture } from '../helpers'

const NOV_URL = monthUrl(2026, 11)
const november = parseToyotaPage(fixture('toyota-arena-tokyo/2026-11.html'), NOV_URL)
const december = parseToyotaPage(fixture('toyota-arena-tokyo/2026-12.html'), monthUrl(2026, 12))

describe('monthUrl', () => {
  it('月をゼロ埋めした URL を作る', () => {
    expect(monthUrl(2027, 5)).toBe('https://www.toyota-arena-tokyo.jp/events/?year=2027&month=05')
  })
})

describe('parseToyotaPage', () => {
  it('設営日と PRIVATE を除いて公演だけを読む', () => {
    expect(november.warnings).toEqual([])
    expect(november.drafts).toHaveLength(20)
    expect(november.nonPublic).toBe(6)
    expect(november.drafts.some((draft) => /設営日|PRIVATE/i.test(draft.title))).toBe(false)
  })

  it('表示中の月の公演だけを読む（月ボタンにある他の月は拾わない）', () => {
    expect(november.drafts.every((draft) => draft.periods[0]?.start.startsWith('2026-11'))).toBe(true)
    expect(december.drafts.every((draft) => draft.periods[0]?.start.startsWith('2026-12'))).toBe(true)
  })

  it('B.LEAGUE の試合をスポーツとして、TIPOFF 時刻付きで読む', () => {
    expect(november.drafts[0]).toMatchObject({
      facility: 'toyota-arena-tokyo',
      key: '4d_fykwgt',
      title: 'りそなグループ B.LEAGUE 2026-27 アルバルク東京 vs 宇都宮ブレックス',
      performers: null,
      category: 'sports',
      periods: [{ start: '2026-11-01', end: '2026-11-01' }],
      times: { '2026-11-01': 'TIPOFF：15:05' },
      venue: 'MAIN ARENA',
      url: 'https://www.toyota-arena-tokyo.jp/events/4d_fykwgt/',
    })
  })

  it('今日（11/29）の GIFT を、出演者と時刻付きで読む', () => {
    const gift = november.drafts.find((draft) => draft.key === 'f6zk930tz6h2')
    expect(gift).toMatchObject({
      title: 'GIFT ～Girls Idol Festival Tokyo～',
      category: 'live',
      status: 'scheduled',
      periods: [{ start: '2026-11-29', end: '2026-11-29' }],
      times: { '2026-11-29': '開場11:30 開演13:00' },
    })
    expect(gift?.performers).toMatch(/^iLIFE!、いぎなり東北産/)
    expect(gift?.performers).not.toMatch(/アーティスト/)
  })

  it('【公演中止】を状態として読み、タイトルからは外す', () => {
    const cancelled = november.drafts.filter((draft) => draft.status === 'cancelled')
    expect(cancelled.map((draft) => draft.periods[0]?.start)).toEqual(['2026-11-20', '2026-11-21'])
    expect(cancelled[0]?.title).toBe('2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN')
  })

  it('外部サイトにリンクする公演にも、日付とタイトルから安定した識別子を付ける', () => {
    const external = november.drafts.find((draft) => draft.url === 'https://gift-idol.jp/index.html')
    expect(external?.key).toMatch(/^x[0-9a-f]{10}$/)
    expect(external?.periods).toEqual([{ start: '2026-11-27', end: '2026-11-27' }])
    const again = parseToyotaPage(fixture('toyota-arena-tokyo/2026-11.html'), NOV_URL)
    expect(again.drafts.find((draft) => draft.url === external?.url)?.key).toBe(external?.key)
  })

  it('施設の案内ページ（館内ツアー）は集客イベントとして数えない', () => {
    const tour = november.drafts.find((draft) => draft.title === 'TOYOTA ARENA TOKYO ARENA TOUR')
    expect(tour?.noCrowd).toBe(true)
    expect(november.drafts.filter((draft) => draft.noCrowd)).toHaveLength(1)
  })

  it('画像は next/image のプロキシではなく元画像の URL にする', () => {
    for (const draft of november.drafts) {
      expect(draft.imageUrl).toMatch(/^https:\/\/images\.microcms-assets\.io\/assets\/.+\?w=640&q=75&fm=webp$/)
    }
  })

  it('昼夜2公演の時刻表記をそのまま持つ', () => {
    const joy = december.drafts.find((draft) => draft.key === '27meks9013')
    expect(joy?.times['2026-12-25']).toBe('〈昼の部〉開場 12:00/開演 13:30 〈夜の部〉開場 17:00/開演 18:30')
  })

  it('PDF 由来の部首文字を通常の漢字に直す', () => {
    const chinchiro = december.drafts.find((draft) => draft.key === 'yfoa4y1jwk')
    expect(chinchiro?.performers).toBe('粗品・前田龍二・シモタ・大東翔生')
  })

  it('公演の無い月は空（月の切り替えボタンはあるので、一覧ページとしては読めている）', () => {
    const empty = parseToyotaPage(fixture('toyota-arena-tokyo/2027-05-empty.html'), monthUrl(2027, 5))
    expect(empty).toEqual({ drafts: [], nonPublic: 0, warnings: [], hasMonthNav: true })
  })

  it('月の切り替えボタンが無いページ（メンテナンス画面など）は、一覧として読めていないと報告する', () => {
    const page = parseToyotaPage('<html><body><p>ただいまメンテナンス中です</p></body></html>', NOV_URL)
    expect(page).toEqual({ drafts: [], nonPublic: 0, warnings: [], hasMonthNav: false })
  })

  it('外部リンクの公演に【公演中止】が付いても、識別子は変わらない', () => {
    const before = november.drafts.find((draft) => draft.url === 'https://gift-idol.jp/index.html')
    // 詳細ページの無い 11/27 の項目のタイトルにだけ印を付ける
    const html = fixture('toyota-arena-tokyo/2026-11.html').replace(
      /(2026\.11\.27[\s\S]*?)GIFT ～Girls Idol Festival Tokyo～/,
      '$1【公演中止】GIFT ～Girls Idol Festival Tokyo～'
    )
    const after = parseToyotaPage(html, NOV_URL).drafts.find((draft) => draft.url === 'https://gift-idol.jp/index.html')
    expect(after?.status).toBe('cancelled')
    expect(after?.title).toBe('GIFT ～Girls Idol Festival Tokyo～')
    expect(after?.key).toBe(before?.key)
  })
})

describe('toyotaArenaTokyoSource.collect', () => {
  it('前月から12か月先までの月ページを URL で直接取得する', async () => {
    const requested: string[] = []
    const fetchText = async (url: string): Promise<string> => {
      requested.push(url)
      if (url === monthUrl(2026, 11)) return fixture('toyota-arena-tokyo/2026-11.html')
      if (url === monthUrl(2026, 12)) return fixture('toyota-arena-tokyo/2026-12.html')
      return fixture('toyota-arena-tokyo/2027-05-empty.html')
    }
    const result = await toyotaArenaTokyoSource.collect({ fetchText, today: FIXTURE_TODAY, log: () => {} })

    expect(requested).toHaveLength(14)
    expect(requested[0]).toBe(monthUrl(2026, 10))
    expect(requested[13]).toBe(monthUrl(2027, 11))
    expect(result.problems).toEqual([])
    expect(result.drafts).toHaveLength(20 + 19)
  })

  it('途中の月ページだけが読めない場合も、取得失敗として報告する（その月の公演を消さないため）', async () => {
    const fetchText = async (url: string): Promise<string> => {
      if (url === monthUrl(2026, 11)) return fixture('toyota-arena-tokyo/2026-11.html')
      if (url === monthUrl(2026, 12)) return '<html><body><p>ただいまメンテナンス中です</p></body></html>'
      return fixture('toyota-arena-tokyo/2027-05-empty.html')
    }
    const result = await toyotaArenaTokyoSource.collect({ fetchText, today: FIXTURE_TODAY, log: () => {} })
    expect(result.problems).toEqual([`${monthUrl(2026, 12)}: 公演一覧のページとして読み取れない`])
  })

  it('どの月にも項目が無ければ取得失敗として報告する', async () => {
    const result = await toyotaArenaTokyoSource.collect({
      fetchText: async () => fixture('toyota-arena-tokyo/2027-05-empty.html'),
      today: FIXTURE_TODAY,
      log: () => {},
    })
    expect(result.drafts).toEqual([])
    expect(result.problems).toHaveLength(1)
  })
})
