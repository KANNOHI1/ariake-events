import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TransportView from './TransportView'

vi.mock('next/dynamic', () => ({
  default: () => () => <div data-testid="map-view" />,
}))

const HOLIDAYS = { '2026-11-23': '勤労感謝の日' }

// 時刻はすべて UTC で与える。テストを動かす環境のタイムゾーンに左右されないことを確かめるため。
const MONDAY_AFTERNOON = new Date('2026-04-06T05:30:00Z') // 日本時間 4/6(月) 14:30
const MONDAY_NIGHT = new Date('2026-04-06T14:59:00Z') // 日本時間 4/6(月) 23:59
const SATURDAY_MORNING = new Date('2026-04-11T00:00:00Z') // 日本時間 4/11(土) 09:00
const HOLIDAY_MONDAY = new Date('2026-11-23T05:30:00Z') // 日本時間 11/23(月・祝) 14:30
const LATE_UTC_SUNDAY = new Date('2026-04-12T15:30:00Z') // UTC では日曜、日本時間では 4/13(月) 00:30

const renderAt = (now: Date) => render(<TransportView now={now} holidays={HOLIDAYS} />)

describe('TransportView: 路線の切り替え', () => {
  it('鉄道・BRT・バスのタブがあり、最初は鉄道', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.getByRole('tab', { name: '鉄道' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'BRT' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'バス' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'りんかい線' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'ゆりかもめ' })).toBeInTheDocument()
  })

  it('BRT・バスに切り替えられる', () => {
    renderAt(MONDAY_AFTERNOON)
    fireEvent.click(screen.getByRole('tab', { name: 'BRT' }))
    expect(screen.getByText('有明BRT停留所')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'りんかい線' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'バス' }))
    expect(screen.getByRole('heading', { name: '都バス' })).toBeInTheDocument()
  })

  it('駅名と徒歩分数を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    const card = screen.getByRole('heading', { name: 'ゆりかもめ' }).closest('article') as HTMLElement
    expect(within(card).getByText('有明駅')).toBeInTheDocument()
    expect(within(card).getByText('徒歩2分')).toBeInTheDocument()
  })
})

describe('TransportView: 日本時間での判定', () => {
  it('現在時刻（日本時間）とダイヤ種別を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.getByText('14:30 現在・平日ダイヤ')).toBeInTheDocument()
  })

  it('現在時刻より前の便は出さず、以降の便を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.queryAllByText('09:01')).toHaveLength(0)
    expect(screen.getAllByText('14:34').length).toBeGreaterThan(0)
  })

  it('土曜は土曜ダイヤ', () => {
    renderAt(SATURDAY_MORNING)
    expect(screen.getByText('09:00 現在・土曜ダイヤ')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'バス' }))
    const card = screen.getAllByRole('heading', { name: '海01' })[0]?.closest('article') as HTMLElement
    expect(within(card).getByText('09:02')).toBeInTheDocument()
  })

  it('平日の祝日は休日ダイヤ', () => {
    renderAt(HOLIDAY_MONDAY)
    expect(screen.getByText('14:30 現在・休日ダイヤ')).toBeInTheDocument()
  })

  it('UTC で日付が変わっていなくても、日本時間の曜日で判定する', () => {
    renderAt(LATE_UTC_SUNDAY)
    expect(screen.getByText('00:30 現在・平日ダイヤ')).toBeInTheDocument()
  })

  it('最終便のあとは、運行終了を知らせる', () => {
    renderAt(MONDAY_NIGHT)
    expect(screen.getAllByText('本日の運行は終了しました').length).toBeGreaterThan(0)
  })
})

describe('TransportView: 停留所一覧', () => {
  it('押すと開き、最寄りの停留所（★）を含む一覧を出す', () => {
    renderAt(MONDAY_AFTERNOON)
    const toggle = screen.getAllByRole('button', { name: '停留所一覧を見る' })[0] as HTMLElement
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('国際展示場★')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('国際展示場★')).toBeInTheDocument()
    expect(screen.getByText('新木場')).toBeInTheDocument()
  })
})

describe('TransportView: マップ', () => {
  it('マップに切り替えると地図と絞り込みを出し、時刻表に戻せる', () => {
    renderAt(MONDAY_AFTERNOON)
    fireEvent.click(screen.getByRole('button', { name: 'マップ' }))

    expect(screen.getByTestId('map-view')).toBeInTheDocument()
    // 地図の重なり順を枠の中に閉じ込めている（固定ヘッダーや下部ナビの上に地図がかぶらない）
    expect(screen.getByTestId('map-view').closest('.isolate')).not.toBeNull()
    for (const name of ['全て', '鉄道', 'BRT', 'バス']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    expect(screen.queryByRole('tab', { name: '鉄道' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '時刻表' }))
    expect(screen.queryByTestId('map-view')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '鉄道' })).toBeInTheDocument()
  })
})

describe('TransportView: 注意書き', () => {
  it('時刻表がいつ時点のものかを明記する', () => {
    renderAt(MONDAY_AFTERNOON)
    expect(screen.getByText(/時刻表は2026年4月時点の通常ダイヤです/)).toBeInTheDocument()
  })
})
