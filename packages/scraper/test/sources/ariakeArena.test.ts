import { describe, expect, it } from 'vitest'
import {
  ariakeArenaSource,
  parseArenaPage,
  parseEventDays,
  parseMonthNav,
  parseShowTimes,
  resolveNames,
  resolveYear,
} from '../../src/sources/ariakeArena'
import { FIXTURE_TODAY, fixture } from '../helpers'

const TOP = 'https://ariake-arena.tokyo/event/'
const NOV = { url: TOP, year: 2026, month: 11 }
const JAN = { url: `${TOP}two/`, year: 2027, month: 1 }
const FEB = { url: `${TOP}three/`, year: 2027, month: 2 }

describe('parseMonthNav', () => {
  it('月ナビから5か月分の年月とリンクを読む', () => {
    expect(parseMonthNav(fixture('ariake-arena/current.html'))).toEqual([
      { url: TOP, year: 2026, month: 11 },
      { url: `${TOP}next/`, year: 2026, month: 12 },
      { url: `${TOP}two/`, year: 2027, month: 1 },
      { url: `${TOP}three/`, year: 2027, month: 2 },
      { url: `${TOP}last/`, year: 2027, month: 3 },
    ])
  })

  it('ナビが無ければ空を返す', () => {
    expect(parseMonthNav('<html><body><a href="/event/">EVENT</a></body></html>')).toEqual([])
  })
})

describe('resolveYear', () => {
  it('月ページの年月にいちばん近い年を選ぶ', () => {
    expect(resolveYear({ year: 2026, month: 11 }, 11)).toBe(2026)
    expect(resolveYear({ year: 2026, month: 11 }, 10)).toBe(2026)
    expect(resolveYear({ year: 2026, month: 12 }, 1)).toBe(2027) // 12月ページに載る1月の日付
    expect(resolveYear({ year: 2027, month: 1 }, 12)).toBe(2026) // 1月ページに載る12月の日付
    expect(resolveYear({ year: 2027, month: 1 }, 1)).toBe(2027)
  })
})

describe('parseEventDays', () => {
  it('並んだ日付は個別の開催日として読む', () => {
    expect(parseEventDays(['10.31 SAT', '11.1 SUN', ''], NOV)).toEqual(['2026-10-31', '2026-11-01'])
  })

  it('末尾に "-" の付いた日付は、次の日付までの連続開催として展開する', () => {
    expect(parseEventDays(['1.28 THU -', '1.31 SUN', ''], JAN)).toEqual([
      '2027-01-28',
      '2027-01-29',
      '2027-01-30',
      '2027-01-31',
    ])
  })

  it('年をまたぐ連続開催を展開する', () => {
    expect(parseEventDays(['12.30 WED -', '1.2 SAT'], { year: 2026, month: 12 })).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])
  })

  it('飛び石の日付の間は埋めない', () => {
    expect(parseEventDays(['11.3 TUE', '11.7 SAT'], NOV)).toEqual(['2026-11-03', '2026-11-07'])
  })

  it('日付として読めないものは無視する', () => {
    expect(parseEventDays(['', 'TBA', '13.40 XXX'], NOV)).toEqual([])
  })
})

describe('parseShowTimes', () => {
  it('日付ごとの行を、その日の時刻として読む（曜日は除く）', () => {
    const dates = ['2026-11-28', '2026-11-29']
    expect(parseShowTimes(['11.28 Sat 開場 16:00 / 開演 17:00', '11.29 Sun 開場 15:00 / 開演 16:00'], dates, NOV)).toEqual({
      times: { '2026-11-28': '開場 16:00 / 開演 17:00', '2026-11-29': '開場 15:00 / 開演 16:00' },
      timeNote: null,
    })
  })

  it('日付だけの行に続く行を、その日の時刻として読む（1日2公演）', () => {
    const lines = ['11.18 Wed', '①開場 13:00 / 開演 14:00', '②開場 18:00 / 開演 19:00', '11.19 Thu', '①開場 13:00 / 開演 14:00']
    expect(parseShowTimes(lines, ['2026-11-18', '2026-11-19'], NOV).times).toEqual({
      '2026-11-18': '①開場 13:00 / 開演 14:00 ②開場 18:00 / 開演 19:00',
      '2026-11-19': '①開場 13:00 / 開演 14:00',
    })
  })

  it('日付の無い時刻は全日共通として読む', () => {
    expect(parseShowTimes(['開場16:30 / 開演18:00'], ['2027-02-13', '2027-02-14'], FEB)).toEqual({
      times: {},
      timeNote: '開場16:30 / 開演18:00',
    })
  })

  it('時刻を含まない案内文は捨てる', () => {
    expect(parseShowTimes(['公式サイトをご覧ください'], ['2026-11-14'], NOV)).toEqual({ times: {}, timeNote: null })
  })
})

describe('resolveNames', () => {
  it('副題がツアー名なら、それをタイトルに、公演名欄を出演者にする', () => {
    expect(resolveNames('GLAY', 'GLAY ARENA TOUR 2026-2027 “EXOFIRE”')).toEqual({
      title: 'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
      performers: 'GLAY',
    })
  })

  it('副題が出演者の案内なら、公演名欄をタイトルにする', () => {
    expect(resolveNames('乃木坂スター誕生！SIX LIVE', '出演者：乃木坂46（6期生） / オズワルド and more…')).toEqual({
      title: '乃木坂スター誕生！SIX LIVE',
      performers: '乃木坂46（6期生） / オズワルド and more…',
    })
    expect(resolveNames('HiGH&LOW THE 戦国 LOVE&HATE', '出演者は備考欄をご確認ください')).toEqual({
      title: 'HiGH&LOW THE 戦国 LOVE&HATE',
      performers: null,
    })
  })

  it('副題が無い・同じ場合は出演者なし', () => {
    expect(resolveNames('ナポリ10', '')).toEqual({ title: 'ナポリ10', performers: null })
    expect(resolveNames('CL6th LDH紅白頂上決戦', 'CL6th LDH紅白頂上決戦')).toEqual({
      title: 'CL6th LDH紅白頂上決戦',
      performers: null,
    })
  })
})

describe('parseArenaPage', () => {
  it('当月ページの全公演を読む（月初にかかる前月開始の公演も含む）', () => {
    const { drafts, warnings } = parseArenaPage(fixture('ariake-arena/current.html'), NOV)
    expect(warnings).toEqual([])
    expect(drafts).toHaveLength(7)
    expect(drafts[0]).toMatchObject({
      key: '331',
      title: 'Mr.Children Tour 2026 “Saturday in the park”',
      performers: 'Mr.Children',
      periods: [{ start: '2026-10-31', end: '2026-11-01' }],
      url: 'https://tour.mrchildren.jp/',
    })
  })

  it('今日（11/29）の GLAY を、その日の開場・開演時刻付きで読む', () => {
    const { drafts } = parseArenaPage(fixture('ariake-arena/current.html'), NOV)
    expect(drafts.find((draft) => draft.key === '334')).toMatchObject({
      facility: 'ariake-arena',
      title: 'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
      performers: 'GLAY',
      category: 'live',
      periods: [{ start: '2026-11-28', end: '2026-11-29' }],
      times: { '2026-11-28': '開場 16:00 / 開演 17:00', '2026-11-29': '開場 15:00 / 開演 16:00' },
    })
  })

  it('公演画像は、期限の無い転送 URL のまま持つ（期限付きの転送先 URL は持たない）', () => {
    const { drafts } = parseArenaPage(fixture('ariake-arena/current.html'), NOV)
    for (const draft of drafts) {
      expect(draft.imageUrl).toMatch(/^https:\/\/reserve\.ariake-arena\.tokyo\/rails\/active_storage\/blobs\/redirect\//)
      expect(draft.imageUrl).not.toMatch(/X-Amz-/)
    }
  })

  it('スポーツイベントを見分ける', () => {
    const { drafts } = parseArenaPage(fixture('ariake-arena/current.html'), NOV)
    expect(drafts.find((draft) => draft.key === '340')).toMatchObject({ title: 'SLS TOKYO 2026', category: 'sports', times: {} })
  })

  it('4日連続公演を、日ごとの時刻付きで読む', () => {
    const { drafts } = parseArenaPage(fixture('ariake-arena/two.html'), JAN)
    const touken = drafts.find((draft) => draft.key === '353')
    expect(touken?.periods).toEqual([{ start: '2027-01-28', end: '2027-01-31' }])
    expect(Object.keys(touken?.times ?? {})).toEqual(['2027-01-28', '2027-01-29', '2027-01-30', '2027-01-31'])
    expect(touken?.times['2027-01-30']).toBe('①開場 12:00 / 開演 13:00 ②開場 17:30 / 開演 18:30')
  })

  it('見出し（アーティスト名）側に付いた【公演中止】も状態として読む', () => {
    const html = fixture('ariake-arena/current.html').replace('<p>GLAY</p>', '<p>【公演中止】GLAY</p>')
    const glay = parseArenaPage(html, NOV).drafts.find((draft) => draft.key === '334')
    expect(glay).toMatchObject({
      status: 'cancelled',
      title: 'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
      performers: 'GLAY',
    })
  })

  it('月ナビの無いページ（メンテナンス画面など）は、公演一覧として読めていないと報告する', () => {
    expect(parseArenaPage(fixture('ariake-arena/current.html'), NOV).hasMonthNav).toBe(true)
    expect(parseArenaPage('<html><body><p>ただいまメンテナンス中です</p></body></html>', NOV)).toEqual({
      drafts: [],
      warnings: [],
      hasMonthNav: false,
    })
  })

  it('日付の無い時刻表記は全日共通として持つ', () => {
    const { drafts } = parseArenaPage(fixture('ariake-arena/three.html'), FEB)
    expect(drafts.find((draft) => draft.key === '368')).toMatchObject({
      periods: [{ start: '2027-02-13', end: '2027-02-14' }],
      times: {},
      timeNote: '開場16:30 / 開演18:00',
    })
  })
})

describe('ariakeArenaSource.collect', () => {
  it('月ナビの全ページをたどり、月またぎで重複する公演は1件にまとめる', async () => {
    const requested: string[] = []
    const fetchText = async (url: string): Promise<string> => {
      requested.push(url)
      if (url === TOP) return fixture('ariake-arena/current.html')
      if (url === `${TOP}two/`) return fixture('ariake-arena/two.html')
      if (url === `${TOP}three/`) return fixture('ariake-arena/three.html')
      // next/ と last/ は当月と同じ内容を返し、重複排除を確かめる
      return fixture('ariake-arena/current.html')
    }
    const result = await ariakeArenaSource.collect({ fetchText, today: FIXTURE_TODAY, log: () => {} })

    expect(requested).toEqual([TOP, `${TOP}next/`, `${TOP}two/`, `${TOP}three/`, `${TOP}last/`])
    expect(result.problems).toEqual([])
    expect(result.drafts).toHaveLength(7 + 3 + 4)
    expect(new Set(result.drafts.map((draft) => draft.key)).size).toBe(result.drafts.length)
  })

  it('途中の月ページだけが読めない場合も、取得失敗として報告する（その月の公演を消さないため）', async () => {
    const fetchText = async (url: string): Promise<string> =>
      url === `${TOP}two/` ? '<html><body>503 Service Unavailable</body></html>' : fixture('ariake-arena/current.html')
    const result = await ariakeArenaSource.collect({ fetchText, today: FIXTURE_TODAY, log: () => {} })
    expect(result.problems).toEqual([`${TOP}two/: 公演一覧のページとして読み取れない`])
  })

  it('月ナビを読めなければ取得失敗として報告する', async () => {
    const result = await ariakeArenaSource.collect({
      fetchText: async () => '<html><body></body></html>',
      today: FIXTURE_TODAY,
      log: () => {},
    })
    expect(result.drafts).toEqual([])
    expect(result.problems).toHaveLength(1)
  })
})
