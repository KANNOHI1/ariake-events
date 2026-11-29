import { describe, expect, it } from 'vitest'
import {
  detailKeyOf,
  isListPage,
  parseCalendarApi,
  parseDetail,
  parseListKeys,
  tokyoGardenTheaterSource,
} from '../../src/sources/tokyoGardenTheater'
import { FIXTURE_TODAY, fixture } from '../helpers'

const BASE = 'https://www.shopping-sumitomo-rd.com/tokyo_garden_theater'
const detailUrl = (key: string): string => `${BASE}/schedule/${key}/`

const parseEvent = (file: string, key: string, calendarDates: string[] = []) => {
  const result = parseDetail(fixture(`tokyo-garden-theater/${file}`), detailUrl(key), calendarDates)
  if (result.kind !== 'event') throw new Error(`expected event, got ${result.kind}`)
  return result.draft
}

describe('parseCalendarApi', () => {
  const calendar = parseCalendarApi(fixture('tokyo-garden-theater/calendar-2026-11.json'))

  it('開催が始まった公演も、当月分は日付付きで返ってくる', () => {
    // 11/29 時点の「イベント一覧」からは消えている Endless SHOCK
    expect([...(calendar.get('5807') ?? [])].sort()).toEqual(['2026-11-28', '2026-11-29', '2026-11-30'])
  })

  it('ゼロ埋めの無い日付（2026-11-1）を正規化し、月またぎの日付も拾う', () => {
    expect([...(calendar.get('5472') ?? [])].sort()).toEqual(['2026-10-31', '2026-11-01'])
  })

  it('想定外の形は空として扱う', () => {
    expect(parseCalendarApi('[]').size).toBe(0)
    expect(parseCalendarApi('{"2026-13-40":"https://example.com/"}').size).toBe(0)
  })
})

describe('parseListKeys', () => {
  it('一覧ページから詳細ページの番号を重複なく拾う', () => {
    const keys = parseListKeys(fixture('tokyo-garden-theater/list-2026-12.html'))
    expect(keys).toHaveLength(12)
    expect(keys).toContain('4423')
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('「該当するイベントはありません」のページは空', () => {
    expect(parseListKeys(fixture('tokyo-garden-theater/list-empty.html'))).toEqual([])
  })
})

describe('isListPage', () => {
  it('月ナビのあるページだけを一覧ページとみなす（0件のページも一覧ページ）', () => {
    expect(isListPage(fixture('tokyo-garden-theater/list-2026-12.html'))).toBe(true)
    expect(isListPage(fixture('tokyo-garden-theater/list-empty.html'))).toBe(true)
    expect(isListPage('<html><body><p>ただいまメンテナンス中です</p></body></html>')).toBe(false)
  })
})

describe('detailKeyOf', () => {
  it('絶対・相対どちらの URL からも番号を取り出す', () => {
    expect(detailKeyOf(detailUrl('5807'))).toBe('5807')
    expect(detailKeyOf('/tokyo_garden_theater/schedule/4423/')).toBe('4423')
    expect(detailKeyOf(`${BASE}/schedule/`)).toBeNull()
    expect(detailKeyOf(`${BASE}/schedule/?date=2026-12`)).toBeNull()
  })
})

describe('parseDetail', () => {
  it('複数日・1日2公演（Endless SHOCK）を日付ごとの時刻付きで読む', () => {
    const draft = parseEvent('detail-5807.html', '5807')
    expect(draft).toMatchObject({
      facility: 'tokyo-garden-theater',
      key: '5807',
      title: 'Endless SHOCK Memories -CONTINUE-',
      category: 'live',
      status: 'scheduled',
      periods: [{ start: '2026-11-28', end: '2026-11-30' }],
      times: {
        '2026-11-28': '開演 18:00',
        '2026-11-29': '開演 13:00 ／ 開演 19:00',
        '2026-11-30': '開演 13:00',
      },
      url: detailUrl('5807'),
    })
    expect(draft.performers).toMatch(/^堂本光一 佐藤勝利（timelesz）/)
    expect(draft.imageUrl).toMatch(/^https:\/\/www\.shopping-sumitomo-rd\.com\/.+\.jpg$/)
  })

  it('開場・開演の両方がある2日間公演を読む', () => {
    const draft = parseEvent('detail-4423.html', '4423')
    expect(draft.title).toBe('なとり ONE-MAN LIVE TOUR「行進」')
    expect(draft.performers).toBe('なとり')
    expect(draft.periods).toEqual([{ start: '2026-12-05', end: '2026-12-06' }])
    expect(draft.times).toEqual({
      '2026-12-05': '開場 17:00 / 開演 18:00',
      '2026-12-06': '開場 15:00 / 開演 16:00',
    })
  })

  it('同じ日の昼夜2公演を1日分にまとめる', () => {
    const draft = parseEvent('detail-5815.html', '5815')
    expect(draft.periods).toEqual([{ start: '2027-01-23', end: '2027-01-23' }])
    expect(draft.times).toEqual({ '2027-01-23': '開場 12:00 / 開演 13:00 ／ 開場 18:00 / 開演 19:00' })
  })

  it('画像の無い公演は imageUrl を null にする', () => {
    expect(parseEvent('detail-5338.html', '5338').imageUrl).toBeNull()
  })

  it('出演者欄に付いた【公演中止】も状態として読む', () => {
    const html = fixture('tokyo-garden-theater/detail-4423.html').replace(
      /(<h2 class="title"[^>]*>)なとり/,
      '$1【公演中止】なとり'
    )
    const result = parseDetail(html, detailUrl('4423'))
    expect(result.kind === 'event' && result.draft).toMatchObject({
      status: 'cancelled',
      title: 'なとり ONE-MAN LIVE TOUR「行進」',
      performers: 'なとり',
    })
  })

  it('非公開（Private）の利用は公演として扱わない', () => {
    const result = parseDetail(fixture('tokyo-garden-theater/detail-5683-private.html'), detailUrl('5683'))
    expect(result.kind).toBe('private')
  })

  it('カレンダー API にだけある日付も開催日に加える', () => {
    const draft = parseEvent('detail-4423.html', '4423', ['2026-12-07'])
    expect(draft.periods).toEqual([{ start: '2026-12-05', end: '2026-12-07' }])
  })

  it('時刻欄が無くても、ページ上部の開始日〜終了日から開催日を補う', () => {
    const html = fixture('tokyo-garden-theater/detail-5807.html').replace(/<dd>[\s\S]*?<\/dd>/g, '')
    const result = parseDetail(html, detailUrl('5807'))
    expect(result.kind === 'event' && result.draft.periods).toEqual([{ start: '2026-11-28', end: '2026-11-30' }])
    expect(result.kind === 'event' && result.draft.times).toEqual({})
  })

  it('本文の無いページは読み取り不能として報告する', () => {
    expect(parseDetail('<html><body><main></main></body></html>', detailUrl('1'))).toEqual({
      kind: 'unreadable',
      reason: '詳細ページの本文が見つからない',
    })
  })
})

describe('tokyoGardenTheaterSource.collect', () => {
  it('一覧から消えた開催中の公演を、カレンダー API 経由で取得する', async () => {
    const requested: string[] = []
    const fetchText = async (url: string, options?: { form?: Record<string, string> }): Promise<string> => {
      requested.push(options?.form ? `${url} date=${options.form.date}` : url)
      if (url.endsWith('/api_event/')) {
        return options?.form?.date === '2026-11' ? fixture('tokyo-garden-theater/calendar-2026-11.json') : '{}'
      }
      if (url.includes('/schedule/?date=')) return fixture('tokyo-garden-theater/list-empty.html')
      if (url === detailUrl('5807')) return fixture('tokyo-garden-theater/detail-5807.html')
      if (url === detailUrl('5683')) return fixture('tokyo-garden-theater/detail-5683-private.html')
      // それ以外の詳細ページは、内容の同じページで代用する（番号は URL から決まる）
      return fixture('tokyo-garden-theater/detail-4423.html')
    }

    const result = await tokyoGardenTheaterSource.collect({ fetchText, today: FIXTURE_TODAY, log: () => {} })

    expect(result.problems).toEqual([])
    expect(result.warnings).toEqual([])
    const shock = result.drafts.find((draft) => draft.key === '5807')
    expect(shock?.title).toBe('Endless SHOCK Memories -CONTINUE-')
    expect(shock?.periods).toEqual([{ start: '2026-11-28', end: '2026-11-30' }])

    // 前月（10月）から12か月先（2027年11月）までカレンダー API を引く。月はゼロ埋めしない
    const apiCalls = requested.filter((entry) => entry.includes('/api_event/'))
    expect(apiCalls).toHaveLength(14)
    expect(apiCalls[0]).toMatch(/date=2026-10$/)
    expect(apiCalls[3]).toMatch(/date=2027-1$/)
    // 一覧ページは、これからの日付がある月（11月）だけ見る
    expect(requested.filter((entry) => entry.includes('/schedule/?date='))).toEqual([`${BASE}/schedule/?date=2026-11`])
  })

  it('一覧ページが一覧として読めなければ、取得失敗として報告する', async () => {
    const fetchText = async (url: string, options?: { form?: Record<string, string> }): Promise<string> => {
      if (url.endsWith('/api_event/')) {
        return options?.form?.date === '2026-11' ? fixture('tokyo-garden-theater/calendar-2026-11.json') : '{}'
      }
      if (url.includes('/schedule/?date=')) return '<html><body><p>ただいまメンテナンス中です</p></body></html>'
      return fixture('tokyo-garden-theater/detail-4423.html')
    }
    const result = await tokyoGardenTheaterSource.collect({ fetchText, today: FIXTURE_TODAY, log: () => {} })
    expect(result.problems).toEqual([`${BASE}/schedule/?date=2026-11: イベント一覧のページとして読み取れない`])
  })

  it('カレンダー API が JSON 以外（エラー画面など）を返したら、例外にして取得失敗にする', async () => {
    const fetchText = async (): Promise<string> => '<html><body>502 Bad Gateway</body></html>'
    await expect(tokyoGardenTheaterSource.collect({ fetchText, today: FIXTURE_TODAY, log: () => {} })).rejects.toThrow()
  })
})
