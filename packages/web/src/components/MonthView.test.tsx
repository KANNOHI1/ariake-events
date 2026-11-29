import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BLEAGUE, EXPO, TODAY, makeDataset } from '../test/fixtures'
import { NO_FILTERS, type Filters } from '../lib/urlState'
import MonthView from './MonthView'

const setup = (filters: Filters = NO_FILTERS, today = TODAY) => {
  const onOpenDate = vi.fn()
  const onResetFilters = vi.fn()
  render(
    <MonthView dataset={makeDataset()} today={today} filters={filters} layout="list" onOpenDate={onOpenDate} onResetFilters={onResetFilters} />
  )
  return { onOpenDate, onResetFilters }
}

const dayHeadings = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
const sections = () => screen.getAllByRole('region').map((section) => section.getAttribute('aria-label'))

describe('MonthView: 今月', () => {
  it('今日から先の予定を、日付ごとにまとめて出す', () => {
    setup()
    expect(screen.getByRole('heading', { level: 2, name: '2026年11月' })).toBeInTheDocument()
    expect(sections()).toEqual(['11月29日(日)'])
    expect(dayHeadings()[0]).toBe('11月29日(日)今日')
  })

  it('日付の見出しに、その日の混雑予想と想定来場者数を添える', () => {
    setup()
    const section = screen.getByRole('region', { name: '11月29日(日)' })
    expect(within(section).getByText('非常に混雑')).toBeInTheDocument()
    expect(within(section).getByText('想定 約6.3万人')).toBeInTheDocument()
  })

  it('昨日から続いている公演も、今日の欄に載せる', () => {
    setup()
    const section = screen.getByRole('region', { name: '11月29日(日)' })
    expect(within(section).getByText('Endless SHOCK Memories -CONTINUE-')).toBeInTheDocument()
    expect(within(section).getByText('11/28(土)〜11/30(月)')).toBeInTheDocument()
  })

  it('「月初から表示」で過ぎた日も出せる', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '月初から表示' }))
    // キャンペーン（11/20〜）、GLAY・SHOCK（11/28〜）、当日開始分（11/29）
    expect(sections()).toEqual(['11月20日(金)', '11月28日(土)', '11月29日(日)'])
    expect(screen.getByRole('button', { name: '今日から表示' })).toBeInTheDocument()
  })

  it('月初が今日なら、切り替えボタンは出さない', () => {
    setup(NO_FILTERS, '2026-12-01')
    expect(screen.queryByRole('button', { name: '月初から表示' })).not.toBeInTheDocument()
  })
})

describe('MonthView: 月の移動', () => {
  it('次の月では、各イベントを開始日に1回だけ載せる', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))

    expect(screen.getByRole('heading', { level: 2, name: '2026年12月' })).toBeInTheDocument()
    expect(sections()).toEqual(['12月1日(火)', '12月2日(水)', '12月6日(日)'])
    expect(screen.getAllByText(EXPO.title)).toHaveLength(1) // 3日間の展示会
    expect(screen.getByText(BLEAGUE.title)).toBeInTheDocument()
  })

  it('年をまたいで移動できる', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(screen.getByRole('heading', { level: 2, name: '2027年1月' })).toBeInTheDocument()
    // 11月から続くキャンペーンが、1月の初日にまとまる
    expect(sections()).toEqual(['1月1日(金)'])
    expect(screen.getByText('元日')).toBeInTheDocument()
  })

  it('予定の無い月はその旨を出す', () => {
    setup()
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(screen.getByText('2027年4月のイベントはまだ発表されていません')).toBeInTheDocument()
  })

  it('日付の見出しを押すと、その日を開く', () => {
    const { onOpenDate } = setup()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    fireEvent.click(within(screen.getByRole('region', { name: '12月6日(日)' })).getByRole('button', { name: /12月6日/ }))
    expect(onOpenDate).toHaveBeenCalledWith('2026-12-06')
  })
})

describe('MonthView: 絞り込み', () => {
  it('条件に合うイベントだけを出す', () => {
    setup({ facility: 'tokyo-big-sight', category: null })
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(sections()).toEqual(['12月2日(水)'])
  })

  it('0件になったら解除ボタンを出す', () => {
    const { onResetFilters } = setup({ facility: null, category: 'kids' })
    expect(screen.getByText('条件に合うイベントはありません')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '絞り込みを解除' }))
    expect(onResetFilters).toHaveBeenCalledOnce()
  })
})
