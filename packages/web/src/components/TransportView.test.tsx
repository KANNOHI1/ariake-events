import { FACILITIES, splitISODate, tokyoDateOf, type BusDataset } from '@ariake/shared'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ACCESS_CHECKED_ON, OPERATOR_SITES, VENUE_ACCESS, type VenueAccess } from '../data/access'
import { BUS_OFFICIAL_URL, busDataset } from '../data/busTimetable'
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

// 公式の運行カレンダー（どの日にどのダイヤか）を持つ、作り物のバス時刻表
const WEEKDAYS = ['2026-04-06', '2026-04-13']
const SATURDAYS = ['2026-04-11']
// 8/13(木) は祝日ではないが、公式の運行カレンダーが休日のダイヤにしている日（年末のような特別な日の代わり）
const HOLIDAYS_LISTED = ['2026-04-12', '2026-08-13', '2026-11-23']
const BUS: BusDataset = {
  schemaVersion: 2,
  // 作った日時は、`renderAt` が「表示している時刻の1時間前」に差し替える（更新が止まっていない状態）
  generatedAt: '2026-04-05T21:07:00.000Z',
  sourceUpdatedAt: '2026-04-01T03:00:00+09:00',
  stops: [
    {
      name: '一丁目',
      routes: [
        {
          name: '海01',
          directions: [
            {
              destination: '駅前',
              schedules: [
                // 14:30 以降が 8 本（表示は 6 本まで）。14:46 は途中の「車庫前」止まり
                { kinds: ['weekday'], dates: WEEKDAYS, departures: ['09:00', '14:20', '14:30', '14:38', '14:46 車庫前', '15:00', '15:10', '15:20', '15:30', '15:40'] },
                { kinds: ['saturday'], dates: SATURDAYS, departures: ['08:50', '09:00', '09:10'] },
                { kinds: ['holiday'], dates: HOLIDAYS_LISTED, departures: ['14:10', '14:35'] },
              ],
            },
            {
              destination: '車庫',
              schedules: [
                // 14:30 以降が 2 本。20:00 以降は無い
                { kinds: ['weekday'], dates: WEEKDAYS, departures: ['14:26', '14:35', '19:50'] },
                { kinds: ['saturday'], dates: SATURDAYS, departures: ['09:02'] },
                { kinds: ['holiday'], dates: HOLIDAYS_LISTED, departures: ['14:32'] },
              ],
            },
          ],
        },
      ],
    },
    {
      name: '二丁目',
      routes: [
        { name: '海01', directions: [{ destination: '駅前', schedules: [{ kinds: ['weekday'], dates: WEEKDAYS, departures: ['14:40'] }] }] },
        // 土日祝だけ走る系統
        {
          name: '急行05',
          directions: [
            {
              destination: '科学館',
              schedules: [
                { kinds: ['saturday'], dates: SATURDAYS, departures: ['09:40'] },
                { kinds: ['holiday'], dates: HOLIDAYS_LISTED, departures: ['10:00'] },
              ],
            },
          ],
        },
      ],
    },
    {
      name: '三丁目',
      routes: [
        { name: '海01', directions: [{ destination: '駅前', schedules: [{ kinds: ['weekday'], dates: WEEKDAYS, departures: ['14:45'] }] }] },
        // 公式の運行カレンダーが、祝日（11/23）や、ほかの系統が休日ダイヤの日（8/13）を、平日のまま載せている系統。4/13(月) は載っていない
        {
          name: '都04',
          directions: [
            {
              destination: '勝どき',
              schedules: [
                { kinds: ['weekday'], dates: ['2026-04-06', '2026-08-13', '2026-11-23'], departures: ['14:50', '16:00'] },
                { kinds: ['holiday'], dates: ['2026-04-12'], departures: ['15:15'] },
              ],
            },
          ],
        },
        // 土曜と休日が同じ時刻表の方面（駅前行）と、土曜だけ走る方面（科学館行）
        {
          name: '東16',
          directions: [
            {
              destination: '駅前',
              schedules: [
                { kinds: ['weekday'], dates: WEEKDAYS, departures: ['14:55'] },
                { kinds: ['saturday', 'holiday'], dates: SATURDAYS, departures: ['10:00', '10:30'] },
              ],
            },
            { destination: '科学館', schedules: [{ kinds: ['saturday'], dates: SATURDAYS, departures: ['09:45'] }] },
          ],
        },
      ],
    },
  ],
}

const HOUR_MS = 60 * 60 * 1000
/** その時刻の画面を出す。バス時刻表は、既定では1時間前に作られたもの（更新が止まっていない状態）として渡す */
const renderAt = (now: Date, busAgeHours = 1) =>
  render(
    <TransportView
      now={now}
      holidays={HOLIDAYS}
      venues={VENUES}
      bus={{ ...BUS, generatedAt: new Date(now.getTime() - busAgeHours * HOUR_MS).toISOString() }}
    />
  )
/** バス時刻表の上に出る断り（1つの枠にまとめて出る。その中の1件ずつ）。枠が無ければ空 */
const notes = () => {
  const box = screen.queryByRole('note')
  return box ? within(box).getAllByRole('listitem').map((item) => item.textContent ?? '') : []
}
const CHECK_OFFICIAL = '下の時刻は、実際の運行と異なる場合があります。都バスの公式サイトで確認してください。'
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
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['海01', '急行05'])
    expect(readTable(cardOf('海01'))).toEqual({ headers: ['駅前行'], rows: [['14:40']] })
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
})

describe('TransportView: バス時刻表（これから出る便）', () => {
  it('今日の日付と現在時刻を、日本時間で出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    expect(screen.getByText('4月6日(月) 14:30 現在')).toBeInTheDocument()
  })

  it('方面ごとの列に、現在時刻以降の便を6本まで並べ、残りの本数を列ごとに出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    expect(readTable(cardOf('海01'))).toEqual({
      headers: ['駅前行', '車庫行'],
      rows: [
        ['14:30', '14:35'], // ちょうどの便は含む。14:20・14:26 は過ぎているので出さない
        ['14:38', '19:50'],
        ['14:46車庫前行', ''], // 途中止まりの便は、行き先を添える
        ['15:00', ''],
        ['15:10', ''],
        ['15:20', ''],
        ['ほか 2 本', ''], // 駅前行は 8 本中 6 本を表示。車庫行は全部出ている
      ],
    })
  })

  it('片方の方面だけ先に終わったときは、表を出したまま、終わった列に「運行終了」と出す', () => {
    renderAt(MONDAY_LATE_AFTERNOON) // 15:45: 駅前行は 15:40 が最終。車庫行は 19:50 が残っている
    openBus()
    expect(readTable(cardOf('海01'))).toEqual({ headers: ['駅前行', '車庫行'], rows: [['運行終了', '19:50']] })
  })

  it('すべての方面が終わったら、表の代わりに運行終了を知らせる', () => {
    renderAt(MONDAY_EVENING) // 20:00
    openBus()
    expect(within(cardOf('海01')).getByText('本日の運行は終了しました')).toBeInTheDocument()
    expect(within(cardOf('海01')).queryByRole('table')).not.toBeInTheDocument()
  })

  it('その曜日に走らない系統は「本日の運行はありません」と出す（推定の注意書きは出さない）', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '二丁目' }))
    expect(within(cardOf('急行05')).getByText('本日の運行はありません')).toBeInTheDocument()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('公式の運行カレンダーで土曜とされている日は、土曜のダイヤ', () => {
    renderAt(SATURDAY_MORNING)
    openBus()
    expect(screen.getByText('4月11日(土) 09:00 現在')).toBeInTheDocument()
    expect(readTable(cardOf('海01')).rows).toEqual([
      ['09:00', '09:02'],
      ['09:10', ''],
    ])
  })

  it('平日でも、公式の運行カレンダーが休日としている日（祝日）は、休日のダイヤ', () => {
    renderAt(HOLIDAY_MONDAY)
    openBus()
    expect(readTable(cardOf('海01')).rows).toEqual([['14:35', '14:32']])
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it('UTC で日付が変わっていなくても、日本時間の日付でダイヤを選ぶ', () => {
    renderAt(LATE_UTC_SUNDAY) // UTC では 4/12(日)、日本時間では 4/13(月) 00:30
    openBus()
    expect(screen.getByText('4月13日(月) 00:30 現在')).toBeInTheDocument()
    expect(readTable(cardOf('海01')).rows[0]).toEqual(['09:00', '14:26'])
  })

  it('片方の方面だけ今日は走らないときは、その列に「本日は運行なし」と出す（「運行終了」とは書かない）', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    // 科学館行は土曜だけ。月曜の今日は、公式カレンダーにも載っておらず、平日の時刻表も無い
    expect(readTable(cardOf('東16'))).toEqual({ headers: ['駅前行', '科学館行'], rows: [['14:55', '本日は運行なし']] })
    expect(notes()).toEqual([])
  })

  it('公式の運行カレンダーに無い日は、曜日から推定したダイヤを出し、どの系統が推定かを知らせる', () => {
    renderAt(new Date('2026-05-07T05:30:00Z')) // 日本時間 5/7(木) 14:30。カレンダーに載っていない
    openBus()
    expect(readTable(cardOf('海01')).rows[0]).toEqual(['14:30', '14:35']) // 平日のダイヤで代用
    expect(notes()).toEqual(['海01 は、今日のダイヤを公式の運行カレンダーで確かめられないため、推定で平日のダイヤを表示しています。'])
    // 断りの枠の最後に、公式サイトで確かめるよう案内する
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent(CHECK_OFFICIAL)
    expect(within(note).getByRole('link', { name: '都バスの公式サイト' })).toHaveAttribute('href', BUS_OFFICIAL_URL)
  })

  it('推定の注意書きは、選んでいる停留所の系統について出す', () => {
    renderAt(new Date('2026-04-13T05:30:00Z')) // 日本時間 4/13(月) 14:30。一丁目の系統は公式カレンダーに載っている
    openBus()
    expect(notes()).toEqual([])

    // 三丁目の 都04 は、4/13 が公式カレンダーに載っていない
    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    expect(notes()).toEqual(['都04 は、今日のダイヤを公式の運行カレンダーで確かめられないため、推定で平日のダイヤを表示しています。'])
    expect(readTable(cardOf('都04')).rows[0]).toEqual(['14:50'])
  })

  it('土曜と休日が同じ時刻表の方面は、公式カレンダーに無い日曜にも、その時刻表で代用する', () => {
    renderAt(new Date('2026-05-10T00:00:00Z')) // 日本時間 5/10(日) 09:00。カレンダーに載っていない
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    // 駅前行は土曜・休日共通の時刻表で代用。科学館行は土曜だけなので、日曜は走らない
    expect(readTable(cardOf('東16'))).toEqual({ headers: ['駅前行', '科学館行'], rows: [['10:00', '本日は運行なし'], ['10:30', '']] })
    expect(notes()).toEqual(['都04・東16 は、今日のダイヤを公式の運行カレンダーで確かめられないため、推定で休日のダイヤを表示しています。'])
  })

  it('祝日なのに公式の運行カレンダーが平日のダイヤにしている系統は、公式どおりに出したうえで、食い違いを知らせる', () => {
    renderAt(HOLIDAY_MONDAY) // 日本時間 11/23(月・祝) 14:30
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    expect(readTable(cardOf('都04')).rows).toEqual([['14:50'], ['16:00']]) // 公式カレンダーのとおり、平日のダイヤ
    expect(notes()).toContain('今日は祝日ですが、都04 は公式の運行カレンダーで平日のダイヤになっているため、平日のダイヤを表示しています。')
    expect(screen.getByRole('note')).toHaveTextContent(CHECK_OFFICIAL)
  })

  it('平日でも、公式の運行カレンダーで大半の系統が休日ダイヤの日は、載っていない系統も休日のダイヤで代用する', () => {
    renderAt(new Date('2026-08-13T05:30:00Z')) // 日本時間 8/13(木) 14:30。祝日ではないが、一丁目・二丁目の系統は公式に休日ダイヤ
    openBus()
    expect(readTable(cardOf('海01')).rows).toEqual([['14:35', '14:32']]) // 公式カレンダーのとおり、休日のダイヤ
    expect(notes()).toEqual([])

    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    // 東16 は 8/13 が公式カレンダーに無い。曜日だけなら平日だが、ほかの系統に合わせて休日のダイヤ（10:00・10:30 は過ぎている）
    expect(within(cardOf('東16')).getByText('本日の運行は終了しました')).toBeInTheDocument()
    expect(notes()).toEqual([
      '東16 は、今日のダイヤを公式の運行カレンダーで確かめられないため、推定で休日のダイヤを表示しています。',
      // 都04 は公式カレンダーが平日のまま。公式どおりに出し、食い違いを知らせる
      '今日はほかの系統が休日・土曜のダイヤで運行する日ですが、都04 は公式の運行カレンダーで平日のダイヤになっているため、平日のダイヤを表示しています。',
    ])
  })

  it('平日に公式どおり平日のダイヤを出しているだけなら、食い違いの注意書きは出さない', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    expect(readTable(cardOf('都04')).rows[0]).toEqual(['14:50'])
    expect(notes()).toEqual([])
  })

  it('バス時刻表の更新が 30 時間を超えて止まっていたら、時刻が古いかもしれないことを知らせる', () => {
    renderAt(MONDAY_AFTERNOON, 31) // 31時間前（日本時間 4/5 07:30）に作られたまま
    openBus()
    expect(notes()).toEqual(['バス時刻表の自動更新が止まっています（最終更新 4/5 07:30）。下の時刻は古い可能性があります。'])
    expect(within(screen.getByRole('note')).getByRole('link', { name: '都バスの公式サイト' })).toHaveAttribute('href', BUS_OFFICIAL_URL)
  })

  it('1日2回の更新のあいだ（30 時間以内）なら、更新停止の注意書きは出さない', () => {
    renderAt(MONDAY_AFTERNOON, 29)
    openBus()
    expect(notes()).toEqual([])
  })

  it('年末年始は、特別ダイヤの注意書きを出す', () => {
    renderAt(YEAR_END)
    openBus()
    expect(notes()).toContain('年末年始は、特別なダイヤで運行することがあります。')
    expect(screen.getByRole('note')).toHaveTextContent(CHECK_OFFICIAL)
  })

  it('断りが重なる日も、枠は1つにまとめる（年末に、推定の系統と、公式が平日扱いの系統がある場合）', () => {
    // 日本時間 12/29(火) 10:00。三丁目: 海01 は平日の時刻表だけで今日は載っていない（推定で平日）、
    // 都04・東16 も載っていない（都04 は平日・休日の時刻表を持つ → 推定で平日）
    renderAt(YEAR_END)
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '三丁目' }))
    expect(screen.getAllByRole('note')).toHaveLength(1)
    expect(notes()).toEqual([
      '年末年始は、特別なダイヤで運行することがあります。',
      '海01・都04・東16 は、今日のダイヤを公式の運行カレンダーで確かめられないため、推定で平日のダイヤを表示しています。',
    ])
  })

  it('どの時点の公式データかと、出典を明記する', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const note = screen.getByText(/都バスの公式オープンデータ（2026年4月1日更新分）から自動で作成しています。遅延・運休・臨時ダイヤは反映されません。/)
    expect(within(note).getByRole('link', { name: '都バスの公式サイト' })).toHaveAttribute('target', '_blank')
    expect(screen.getByText(/出典: 東京都交通局・公共交通オープンデータ協議会（クリエイティブ・コモンズ 表示 4.0 国際）/)).toBeInTheDocument()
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

  it('どの停留所を選んでも、公式データにあるすべての系統が出る（データを作った日の朝の時点）', () => {
    // データを作った日の 09:00（日本時間）。その日は公式の運行カレンダーに載っている
    const day = tokyoDateOf(new Date(busDataset.generatedAt))
    render(<TransportView now={new Date(`${day}T00:00:00Z`)} holidays={{}} />)
    openBus()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(busDataset.stops.map((stop) => stop.name))
    for (const stop of busDataset.stops) {
      fireEvent.click(screen.getByRole('tab', { name: stop.name }))
      expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(stop.routes.map((route) => route.name))
      for (const route of stop.routes) {
        // 朝9時なら、どの系統にも表（これから出る便）か「運行なし」の案内がある
        const card = cardOf(route.name)
        const hasTable = within(card).queryByRole('table') !== null
        expect(hasTable || /本日の運行は/.test(card.textContent ?? ''), `${stop.name} ${route.name}`).toBe(true)
        if (hasTable) expect(readTable(card).headers).toEqual(route.directions.map((direction) => `${direction.destination}行`))
      }
    }
  })
})
