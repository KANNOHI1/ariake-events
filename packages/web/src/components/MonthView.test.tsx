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

describe('MonthView: 月の追従', () => {
  it('今月を表示しているときは、月が変わると新しい月に進む', () => {
    const props = { dataset: makeDataset(), filters: NO_FILTERS, layout: 'list' as const, onOpenDate: vi.fn(), onResetFilters: vi.fn() }
    const { rerender } = render(<MonthView {...props} today="2026-11-30" />)
    expect(screen.getByRole('heading', { level: 2, name: '2026年11月' })).toBeInTheDocument()

    rerender(<MonthView {...props} today="2026-12-01" />)
    expect(screen.getByRole('heading', { level: 2, name: '2026年12月' })).toBeInTheDocument()
    expect(sections()[0]).toBe('12月1日(火)')
  })
})

describe('MonthView: 新しく始まるイベントの無い日', () => {
  it('混雑する日は、行だけを出して開催中の件数を添える', () => {
    const dataset = makeDataset()
    dataset.days['2026-12-03'] = { level: 2, visitors: 34_000, byFacility: { 'tokyo-big-sight': 34_000 } }
    render(<MonthView dataset={dataset} today={TODAY} filters={NO_FILTERS} layout="list" onOpenDate={vi.fn()} onResetFilters={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))

    expect(sections()).toEqual(['12月1日(火)', '12月2日(水)', '12月3日(木)', '12月6日(日)'])
    const section = screen.getByRole('region', { name: '12月3日(木)' })
    expect(within(section).getByText('混雑')).toBeInTheDocument()
    expect(within(section).getByText('この日に始まるイベントはありません（開催中のイベント 1件）')).toBeInTheDocument()
  })

  it('混雑しない日（やや混雑まで）は行を出さない', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(sections()).not.toContain('12月3日(木)') // やや混雑
  })

  it('絞り込み中は、条件に合うイベントのある日だけを出す', () => {
    const dataset = makeDataset()
    dataset.days['2026-12-03'] = { level: 3, visitors: 60_000, byFacility: { 'tokyo-big-sight': 60_000 } }
    render(
      <MonthView
        dataset={dataset}
        today={TODAY}
        filters={{ facility: 'toyota-arena-tokyo', category: null }}
        layout="list"
        onOpenDate={vi.fn()}
        onResetFilters={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(sections()).toEqual(['12月6日(日)'])
  })
})

describe('MonthView: 見出し', () => {
  it('見出しの中にボタンを置く（ボタンの中に見出しを入れない）', () => {
    setup()
    const heading = screen.getByRole('heading', { level: 3, name: /11月29日/ })
    expect(within(heading).getByRole('button', { name: '11月29日(日)' })).toBeInTheDocument()
    expect(heading.closest('button')).toBeNull()
  })

  it('記録の無い過去の日には、混雑度のバッジを出さない', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: '月初から表示' }))
    const past = screen.getByRole('region', { name: '11月20日(金)' })
    expect(within(past).queryByText('空いている')).not.toBeInTheDocument()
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
