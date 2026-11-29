import { FACILITIES } from '@ariake/shared'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import TransportView from './TransportView'

const HOLIDAYS = { '2026-11-23': '勤労感謝の日' }

// 時刻はすべて UTC で与える。テストを動かす環境のタイムゾーンに左右されないことを確かめるため。
const MONDAY_AFTERNOON = new Date('2026-04-06T05:30:00Z') // 日本時間 4/6(月) 14:30
const MONDAY_NIGHT = new Date('2026-04-06T14:59:00Z') // 日本時間 4/6(月) 23:59
const SATURDAY_MORNING = new Date('2026-04-11T00:00:00Z') // 日本時間 4/11(土) 09:00
const HOLIDAY_MONDAY = new Date('2026-11-23T05:30:00Z') // 日本時間 11/23(月・祝) 14:30
const LATE_UTC_SUNDAY = new Date('2026-04-12T15:30:00Z') // UTC では日曜、日本時間では 4/13(月) 00:30
const YEAR_END = new Date('2026-12-29T01:00:00Z') // 日本時間 12/29(火) 10:00

const renderAt = (now: Date) => render(<TransportView now={now} holidays={HOLIDAYS} />)
const openBus = () => fireEvent.click(screen.getByRole('button', { name: 'バス時刻表' }))
const cardOf = (heading: string) => screen.getByRole('heading', { name: heading }).closest('article') as HTMLElement
/** 会場カードの中の、ある路線の行（<dt>路線名</dt><dd>駅…</dd>） */
const lineRow = (card: HTMLElement, line: string) => within(card).getByText(line).closest('div') as HTMLElement

describe('TransportView: 会場への行き方', () => {
  it('最初は、5会場それぞれの行き方を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.getByRole('button', { name: '会場への行き方' })).toHaveAttribute('aria-pressed', 'true')
    for (const facility of FACILITIES) {
      expect(screen.getByRole('heading', { level: 3, name: facility.name })).toBeInTheDocument()
    }
  })

  it('路線ごとに、最寄り駅と公式の徒歩分数・出口を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    const theater = cardOf('東京ガーデンシアター')
    const yurikamome = lineRow(theater, 'ゆりかもめ')
    expect(within(yurikamome).getByText('有明駅')).toBeInTheDocument()
    expect(within(yurikamome).getByText('徒歩4分')).toBeInTheDocument()
    expect(within(yurikamome).getByText('2B出口')).toBeInTheDocument()
    expect(within(yurikamome).getByText('有明テニスの森駅')).toBeInTheDocument()

    // りんかい線の最寄りは国際展示場駅（有明テニスの森駅はゆりかもめの駅）
    const rinkai = lineRow(theater, 'りんかい線')
    expect(within(rinkai).getByText('国際展示場駅')).toBeInTheDocument()
    expect(within(rinkai).getByText('徒歩7分')).toBeInTheDocument()
    expect(within(rinkai).queryByText('有明テニスの森駅')).not.toBeInTheDocument()
  })

  it('公式の表記どおり、「約」の付く分数はそのまま出す', () => {
    renderAt(MONDAY_AFTERNOON)
    const arena = cardOf('有明アリーナ')
    expect(within(lineRow(arena, 'りんかい線')).getAllByText('徒歩約17分')).toHaveLength(2)
    expect(within(lineRow(arena, '東京BRT')).getByText('徒歩約8分')).toBeInTheDocument()
  })

  it('公式が分数を示していない停留所には、分数を出さない', () => {
    renderAt(MONDAY_AFTERNOON)
    const bus = lineRow(cardOf('有明ガーデン'), '都バス')
    expect(within(bus).getByText('有明二丁目')).toBeInTheDocument()
    expect(within(bus).queryByText(/徒歩/)).not.toBeInTheDocument()
  })

  it('各会場の公式アクセス案内に、別タブで飛べる', () => {
    renderAt(MONDAY_AFTERNOON)
    const link = screen.getByRole('link', { name: '東京ビッグサイトの公式アクセス案内' })
    expect(link).toHaveAttribute('href', 'https://www.bigsight.jp/visitor/access/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getAllByRole('link', { name: /の公式アクセス案内$/ })).toHaveLength(FACILITIES.length)
  })

  it('公式が来場者に呼びかけている注意を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    const arena = cardOf('有明アリーナ')
    expect(within(arena).getByText(/来場ルートと帰路ルートが決められています/)).toBeInTheDocument()
    expect(within(arena).getByText(/都05-2.*混雑で乗車できないことがあります/)).toBeInTheDocument()
  })

  it('電車・BRT の時刻は載せず、各社の公式サイトに案内する', () => {
    const { container } = renderAt(MONDAY_AFTERNOON)
    const section = screen.getByRole('heading', { level: 2, name: '時刻表・運行情報' }).closest('section') as HTMLElement
    const links = within(section).getAllByRole('link')
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['ゆりかもめ', 'https://www.yurikamome.co.jp/'],
      ['りんかい線', 'https://www.twr.co.jp/'],
      ['東京BRT', 'https://tokyo-brt.co.jp/'],
      ['都バス', 'https://tobus.jp/blsys/navi'],
    ])
    for (const link of links) expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // この画面に、発車時刻（"HH:MM"）は1つも出さない
    expect(container.textContent).not.toMatch(/\d{1,2}:\d{2}/)
  })

  it('情報の出どころと確認日を明記する', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(
      screen.getByText('駅・停留所と徒歩分数は、各会場の公式アクセス案内に書かれている内容です（2026年11月29日確認）。')
    ).toBeInTheDocument()
  })
})

describe('TransportView: バス時刻表', () => {
  it('切り替えると、停留所のタブが出る（最初は有明二丁目）', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

    openBus()
    expect(screen.getByRole('button', { name: 'バス時刻表' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['有明二丁目', '有明小中学校前', '都橋住宅前'])
    expect(screen.getByRole('tab', { name: '有明二丁目' })).toHaveAttribute('aria-selected', 'true')
    expect(within(cardOf('海01')).getByText('有明二丁目 発')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3, name: '東京ガーデンシアター' })).not.toBeInTheDocument()
  })

  it('停留所を切り替えると、その停留所の系統を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    fireEvent.click(screen.getByRole('tab', { name: '有明小中学校前' }))

    expect(screen.getByRole('tab', { name: '有明小中学校前' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['海01', '都05-2', '東16'])
    expect(within(cardOf('都05-2')).getByText('東京駅丸の内南口行')).toBeInTheDocument()
    expect(within(cardOf('都05-2')).getByText('東京ビッグサイト行')).toBeInTheDocument()
  })

  it('時刻を載せていない系統は、名前と公式サイトへの案内だけを出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const note = screen.getByText(/この停留所には 都05-2・東16 も停まります/)
    expect(within(note).getByRole('link', { name: '都バスの公式サイト' })).toHaveAttribute('href', 'https://tobus.jp/blsys/navi')
    expect(screen.queryByRole('heading', { name: '都05-2' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: '都橋住宅前' }))
    expect(screen.queryByText(/この停留所には/)).not.toBeInTheDocument()
  })

  it('現在時刻（日本時間）とダイヤ種別を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    expect(screen.getByText('14:30 現在・平日ダイヤ')).toBeInTheDocument()
  })

  it('現在時刻より前の便は出さず、以降の便を方向ごとに出す', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const card = cardOf('海01')
    expect(within(card).queryByText('14:20')).not.toBeInTheDocument() // 門前仲町行の1本前
    expect(within(card).getByText('14:30')).toBeInTheDocument() // 門前仲町行（ちょうどの便は含む）
    expect(within(card).queryByText('14:26')).not.toBeInTheDocument() // 東京テレポート行の1本前
    expect(within(card).getByText('14:35')).toBeInTheDocument() // 東京テレポート行
    expect(within(card).getByText(/^ほか \d+ 本$/)).toBeInTheDocument()
  })

  it('土曜は土曜ダイヤ', () => {
    renderAt(SATURDAY_MORNING)
    openBus()
    expect(screen.getByText('09:00 現在・土曜ダイヤ')).toBeInTheDocument()
    const card = cardOf('海01')
    expect(within(card).getByText('09:00')).toBeInTheDocument() // 門前仲町行
    expect(within(card).getByText('09:02')).toBeInTheDocument() // 東京テレポート行
  })

  it('平日の祝日は休日ダイヤ', () => {
    renderAt(HOLIDAY_MONDAY)
    openBus()
    expect(screen.getByText('14:30 現在・休日ダイヤ')).toBeInTheDocument()
    expect(within(cardOf('海01')).getByText('14:32')).toBeInTheDocument() // 休日の東京テレポート行
  })

  it('UTC で日付が変わっていなくても、日本時間の曜日で判定する', () => {
    renderAt(LATE_UTC_SUNDAY)
    openBus()
    expect(screen.getByText('00:30 現在・平日ダイヤ')).toBeInTheDocument()
  })

  it('最終便のあとは、運行終了を知らせる', () => {
    renderAt(MONDAY_NIGHT)
    openBus()
    expect(within(cardOf('海01')).getByText('本日の運行は終了しました')).toBeInTheDocument()
  })

  it('どの改正のダイヤかを明記し、公式サイトへ案内する', () => {
    renderAt(MONDAY_AFTERNOON)
    openBus()
    const note = screen.getByText(/都バスの2026年4月1日改正のダイヤです。その後の改正・臨時ダイヤ・遅延は反映していません。/)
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
