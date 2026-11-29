import { FACILITIES, splitISODate } from '@ariake/shared'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ACCESS_CHECKED_ON, OPERATOR_SITES, VENUE_ACCESS, type VenueAccess } from '../data/access'
import { BUS_OFFICIAL_URL, BUS_TIMETABLE_REVISED_ON, busStops, type BusStop } from '../data/busTimetable'
import TransportView from './TransportView'

const HOLIDAYS = { '2026-11-23': '勤労感謝の日' }

// 時刻はすべて UTC で与える。テストを動かす環境のタイムゾーンに左右されないことを確かめるため。
const MONDAY_AFTERNOON = new Date('2026-04-06T05:30:00Z') // 日本時間 4/6(月) 14:30
const MONDAY_LATE_AFTERNOON = new Date('2026-04-06T06:45:00Z') // 日本時間 4/6(月) 15:45
const MONDAY_EVENING = new Date('2026-04-06T11:00:00Z') // 日本時間 4/6(月) 20:00
const SATURDAY_MORNING = new Date('2026-04-11T00:00:00Z') // 日本時間 4/11(土) 09:00
const HOLIDAY_MONDAY = new Date('2026-11-23T05:30:00Z') // 日本時間 11/23(月・祝) 14:30
const LATE_UTC_SUNDAY = new Date('2026-04-12T15:30:00Z') // UTC では日曜、日本時間では 4/13(月) 00:30
const YEAR_END = new Date('2026-12-29T01:00:00Z') // 日本時間 12/29(火) 10:00

// 画面の組み立てを確かめるための小さなデータ。実際のデータ（data/）の中身が変わっても、ここのテストは影響を受けない。
const VENUES: VenueAccess[] = [
  {
    facility: 'tokyo-garden-theater',
    sourceUrl: 'https://theater.example/access/',
    lines: [
      {
        line: 'ゆりかもめ',
        stops: [
          { name: '有明駅', walk: '徒歩4分', detail: '2B出口' },
          { name: '有明テニスの森駅', walk: '徒歩5分' },
        ],
      },
      { line: 'りんかい線', stops: [{ name: '国際展示場駅', walk: '徒歩約7分' }] },
      { line: '都バス', stops: [{ name: '有明二丁目', walk: null, detail: '都05-2・海01' }] },
    ],
  },
  {
    facility: 'ariake-arena',
    sourceUrl: 'https://arena.example/access/',
    lines: [{ line: 'ゆりかもめ', stops: [{ name: '新豊洲駅', walk: '徒歩約8分' }] }],
    notes: ['来場ルートと帰路ルートが決められています。'],
  },
]

const STOPS: BusStop[] = [
  {
    name: '一丁目',
    routes: [
      {
        name: '海01',
        directions: [
          {
            label: '駅前行',
            // 14:30 以降が 8 本（表示は 6 本まで）
            weekday: ['09:00', '14:20', '14:30', '14:38', '14:46', '15:00', '15:10', '15:20', '15:30', '15:40'],
            saturday: ['08:50', '09:00', '09:10'],
            holiday: ['14:10', '14:35'],
          },
          {
            label: '車庫行',
            // 14:30 以降が 2 本。20:00 以降は無い
            weekday: ['14:26', '14:35', '19:50'],
            saturday: ['09:02'],
            holiday: ['14:32'],
          },
        ],
      },
    ],
    otherRoutes: ['都05-2', '東16'],
  },
  {
    name: '二丁目',
    routes: [
      { name: '海01', directions: [{ label: '駅前行', weekday: ['14:40'], saturday: ['09:30'], holiday: ['14:40'] }] },
      { name: '東16', directions: [{ label: '東京駅行', weekday: ['14:50'], saturday: ['09:40'], holiday: ['14:50'] }] },
    ],
  },
  { name: '三丁目', routes: [{ name: '海01', directions: [{ label: '駅前行', weekday: ['14:45'], saturday: ['09:45'], holiday: ['14:45'] }] }] },
]

const renderAt = (now: Date) => render(<TransportView now={now} holidays={HOLIDAYS} venues={VENUES} stops={STOPS} />)
const openBus = () => fireEvent.click(screen.getByRole('button', { name: 'バス時刻表' }))
const cardOf = (heading: string) => screen.getByRole('heading', { name: heading }).closest('article') as HTMLElement
/** 会場カードの中の、ある路線の行（<dt>路線名</dt><dd>駅…</dd>） */
const lineRow = (card: HTMLElement, line: string) => within(card).getByText(line).closest('div') as HTMLElement
/** 系統カードの時刻表を、[列の見出し, 本文の行…, 末尾の行] の文字列の表として読む */
function readTable(card: HTMLElement) {
  const table = within(card).getByRole('table')
  const headers = within(table).getAllByRole('columnheader').map((cell) => cell.textContent)
  const rows = within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
  return { headers, rows }
}
const dateLabel = (date: string) => {
  const { year, month, day } = splitISODate(date)
  return `${year}年${month}月${day}日`
}

describe('TransportView: 会場への行き方', () => {
  it('最初は、会場ごとの行き方を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.getByRole('button', { name: '会場への行き方' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { level: 2, name: '会場への行き方' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      '東京ガーデンシアター',
      '有明アリーナ',
      '時刻表・運行情報',
    ])
  })

  it('路線ごとに、駅・停留所と徒歩分数・補足を、データのとおりに出す', () => {
    renderAt(MONDAY_AFTERNOON)
    const theater = cardOf('東京ガーデンシアター')
    const yurikamome = lineRow(theater, 'ゆりかもめ')
    expect(within(yurikamome).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['有明駅徒歩4分2B出口', '有明テニスの森駅徒歩5分'])

    // 路線と駅を取り違えない（りんかい線の行に、ゆりかもめの駅を出さない）
    const rinkai = lineRow(theater, 'りんかい線')
    expect(within(rinkai).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['国際展示場駅徒歩約7分'])
  })

  it('徒歩分数の無い停留所には、分数を出さない', () => {
    renderAt(MONDAY_AFTERNOON)
    const bus = lineRow(cardOf('東京ガーデンシアター'), '都バス')
    expect(within(bus).getByRole('listitem')).toHaveTextContent('有明二丁目都05-2・海01')
    expect(within(bus).queryByText(/徒歩/)).not.toBeInTheDocument()
  })

  it('会場の公式アクセス案内に、別タブで飛べる（リンクの名前は、見えている文言を含む）', () => {
    renderAt(MONDAY_AFTERNOON)
    // 読み上げ用の「○○の」と、見えている「公式の案内」をつないだ名前になる（間の空白の有無は環境による）
    const link = screen.getByRole('link', { name: /^東京ガーデンシアターの\s*公式の案内$/ })
    expect(link).toHaveAttribute('href', 'https://theater.example/access/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveTextContent('公式の案内')
    expect(screen.getAllByRole('link', { name: /の\s*公式の案内$/ })).toHaveLength(VENUES.length)
  })

  it('注意書きは、ある会場にだけ出す', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(within(cardOf('有明アリーナ')).getByText('来場ルートと帰路ルートが決められています。')).toBeInTheDocument()
    expect(within(cardOf('東京ガーデンシアター')).queryByText(/決められています/)).not.toBeInTheDocument()
  })

  it('電車・BRT の時刻は載せず、各社の公式サイトに案内する', () => {
    const { container } = renderAt(MONDAY_AFTERNOON)
    const section = screen.getByRole('heading', { level: 3, name: '時刻表・運行情報' }).closest('section') as HTMLElement
    const links = within(section).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual(OPERATOR_SITES.map((site) => [site.name, site.url]))
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    // この画面に、発車時刻（"HH:MM"）は1つも出さない
    expect(container.textContent).not.toMatch(/\d{1,2}:\d{2}/)
  })

  it('情報の出どころと、確認した日を明記する', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(
      screen.getByText(`駅・停留所と徒歩分数は、各会場の公式アクセス案内に書かれている内容です（${dateLabel(ACCESS_CHECKED_ON)}確認）。`)
    ).toBeInTheDocument()
  })
})

describe('TransportView: バス時刻表（停留所の切り替え）', () => {
  it('切り替えると、停留所のタブが出る（最初は先頭の停留所）', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

    openBus()
    expect(screen.getByRole('button', { name: 'バス時刻表' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { level: 2, name: 'バス時刻表' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['一丁目', '二丁目', '三丁目'])
    expect(screen.getByRole('tab', { name: '一丁目' })).toHaveAttribute('aria-selected', 'true')
    expect(within(cardOf('海01')).getByText('一丁目 発')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '東京ガーデンシアター' })).not.toBeInTheDocument()
  })

  it('停留所を切り替えると、その停留所の系統を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '二丁目' }))

    expect(screen.getByRole('tab', { name: '二丁目' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: '一丁目' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['海01', '東16'])
    expect(readTable(cardOf('東16'))).toEqual({ headers: ['東京駅行'], rows: [['14:50']] })
  })

  it('タブと内容が結び付いている（読み上げで、どの停留所の内容かが分かる）', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const selected = screen.getByRole('tab', { name: '一丁目' })
    const panel = screen.getByRole('tabpanel')
    expect(selected).toHaveAttribute('aria-controls', panel.id)
    expect(panel).toHaveAttribute('aria-labelledby', selected.id)
    expect(panel).toHaveAccessibleName('一丁目')

    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('三丁目')
  })

  it('矢印キー・Home・End で、選択とフォーカスが一緒に動く（選んでいないタブは Tab キーで止まらない）', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const tab = (name: string) => screen.getByRole('tab', { name })
    expect(screen.getAllByRole('tab').map((entry) => entry.tabIndex)).toEqual([0, -1, -1])

    tab('一丁目').focus()
    fireEvent.keyDown(tab('一丁目'), { key: 'ArrowRight' })
    expect(tab('二丁目')).toHaveAttribute('aria-selected', 'true')
    expect(tab('二丁目')).toHaveFocus()
    expect(screen.getAllByRole('tab').map((entry) => entry.tabIndex)).toEqual([-1, 0, -1])

    fireEvent.keyDown(tab('二丁目'), { key: 'End' })
    expect(tab('三丁目')).toHaveFocus()
    fireEvent.keyDown(tab('三丁目'), { key: 'ArrowRight' }) // 端からは反対の端へ
    expect(tab('一丁目')).toHaveFocus()
    fireEvent.keyDown(tab('一丁目'), { key: 'ArrowLeft' })
    expect(tab('三丁目')).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(tab('三丁目'), { key: 'Home' })
    expect(tab('一丁目')).toHaveAttribute('aria-selected', 'true')
  })

  it('時刻を載せていない系統は、名前と公式サイトへの案内だけを出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const note = screen.getByText(/この停留所には 都05-2・東16 も停まります/)
    expect(within(note).getByRole('link', { name: '都バスの公式サイト' })).toHaveAttribute('href', BUS_OFFICIAL_URL)
    expect(screen.queryByRole('heading', { name: '都05-2' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    expect(screen.queryByText(/この停留所には/)).not.toBeInTheDocument()
  })
})

describe('TransportView: バス時刻表（これから出る便）', () => {
  it('現在時刻（日本時間）とダイヤ種別を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    expect(screen.getByText('14:30 現在・平日ダイヤ')).toBeInTheDocument()
  })

  it('行き先ごとの列に、現在時刻以降の便を6本まで並べ、残りの本数を列ごとに出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    expect(readTable(cardOf('海01'))).toEqual({
      headers: ['駅前行', '車庫行'],
      rows: [
        ['14:30', '14:35'], // ちょうどの便は含む。14:20・14:26 は過ぎているので出さない
        ['14:38', '19:50'],
        ['14:46', ''],
        ['15:00', ''],
        ['15:10', ''],
        ['15:20', ''],
        ['ほか 2 本', ''], // 駅前行は 8 本中 6 本を表示。車庫行は全部出ている
      ],
    })
  })

  it('片方の行き先だけ先に終わったときは、表を出したまま、終わった列に「運行終了」と出す', () => {
    renderAt(MONDAY_LATE_AFTERNOON) // 15:45: 駅前行は 15:40 が最終。車庫行は 19:50 が残っている
    openBus()
    expect(readTable(cardOf('海01'))).toEqual({ headers: ['駅前行', '車庫行'], rows: [['運行終了', '19:50']] })
  })

  it('すべての行き先が終わったら、表の代わりに運行終了を知らせる', () => {
    renderAt(MONDAY_EVENING) // 20:00
    openBus()
    expect(within(cardOf('海01')).getByText('本日の運行は終了しました')).toBeInTheDocument()
    expect(within(cardOf('海01')).queryByRole('table')).not.toBeInTheDocument()
  })

  it('土曜は土曜ダイヤ', () => {
    renderAt(SATURDAY_MORNING)
    openBus()
    expect(screen.getByText('09:00 現在・土曜ダイヤ')).toBeInTheDocument()
    expect(readTable(cardOf('海01')).rows).toEqual([
      ['09:00', '09:02'],
      ['09:10', ''],
    ])
  })

  it('平日の祝日は休日ダイヤ', () => {
    renderAt(HOLIDAY_MONDAY)
    openBus()
    expect(screen.getByText('14:30 現在・休日ダイヤ')).toBeInTheDocument()
    expect(readTable(cardOf('海01')).rows).toEqual([['14:35', '14:32']])
  })

  it('UTC で日付が変わっていなくても、日本時間の曜日で判定する', () => {
    renderAt(LATE_UTC_SUNDAY)
    openBus()
    expect(screen.getByText('00:30 現在・平日ダイヤ')).toBeInTheDocument()
  })

  it('どの改正のダイヤかを明記し、公式サイトへ案内する', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const note = screen.getByText(new RegExp(`都バスの${dateLabel(BUS_TIMETABLE_REVISED_ON)}改正のダイヤです。その後の改正・臨時ダイヤ・遅延は反映していません。`))
    expect(within(note).getByRole('link', { name: '都バスの公式サイト' })).toHaveAttribute('target', '_blank')
  })

  it('年末年始は、特別ダイヤの注意書きを出す', () => {
    renderAt(YEAR_END)
    openBus()
    expect(screen.getByRole('note')).toHaveTextContent('年末年始は特別なダイヤで運行します')
  })

  it('年末年始以外は、注意書きを出さない', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })
})

describe('TransportView: 実際のデータ', () => {
  it('5会場すべての行き方と、公式の案内へのリンクが出る', () => {
    render(<TransportView now={MONDAY_AFTERNOON} holidays={HOLIDAYS} />)
    for (const facility of FACILITIES) {
      expect(screen.getByRole('heading', { level: 3, name: facility.name })).toBeInTheDocument()
    }
    expect(screen.getAllByRole('link', { name: /の\s*公式の案内$/ }).map((link) => link.getAttribute('href'))).toEqual(
      VENUE_ACCESS.map((venue) => venue.sourceUrl)
    )
  })

  it('どの停留所を選んでも、入力したすべての系統の表が出る', () => {
    render(<TransportView now={new Date('2026-04-06T00:00:00Z')} holidays={HOLIDAYS} />) // 平日 09:00
    openBus()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(busStops.map((stop) => stop.name))
    for (const stop of busStops) {
      fireEvent.click(screen.getByRole('tab', { name: stop.name }))
      expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(stop.routes.map((route) => route.name))
      for (const route of stop.routes) {
        expect(readTable(cardOf(route.name)).headers).toEqual(route.directions.map((direction) => direction.label))
      }
    }
  })
})
