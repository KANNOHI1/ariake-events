import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TODAY, makeDataset } from '../test/fixtures'
import { NO_FILTERS, type Filters } from '../lib/urlState'
import CalendarView from './CalendarView'

const setup = (filters: Filters = NO_FILTERS) => {
  const onOpenDate = vi.fn()
  const { container } = render(
    <CalendarView dataset={makeDataset()} today={TODAY} filters={filters} layout="list" onOpenDate={onOpenDate} onResetFilters={vi.fn()} />
  )
  const cell = (date: string) => container.querySelector(`button[data-date="${date}"]`) as HTMLButtonElement
  return { container, cell, onOpenDate }
}

/** PC 幅として振る舞わせる（jsdom には matchMedia が無い） */
const mockDesktop = () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('CalendarView: 月のマス目', () => {
  it('その月の全日を、月曜始まりで並べる', () => {
    const { container } = setup()
    expect(screen.getByRole('heading', { level: 2, name: '2026年11月' })).toBeInTheDocument()
    const cells = container.querySelectorAll('button[data-date]')
    expect(cells).toHaveLength(30)
    // 2026-11-01 は日曜 → 月曜始まりでは6マス空ける
    const grid = cells[0]?.parentElement as HTMLElement
    expect(grid.children).toHaveLength(6 + 30)
    expect(grid.children[6]).toBe(cells[0])
  })

  it('各日に混雑度と件数を持たせ、読み上げ用のラベルを付ける', () => {
    const { cell } = setup()
    expect(cell('2026-11-29')).toHaveAttribute('data-level', '3')
    expect(cell('2026-11-29')).toHaveAccessibleName('11月29日(日)、今日、混雑予想 非常に混雑、イベント4件')
    expect(cell('2026-11-30')).toHaveAccessibleName('11月30日(月)、混雑予想 やや混雑、イベント1件')
    // 過ぎた日: 記録があれば「推計」、無ければ「記録なし」（「空いている」とは言わない）
    expect(cell('2026-11-28')).toHaveAccessibleName('11月28日(土)、推計 混雑、イベント2件')
    expect(cell('2026-11-23')).toHaveAccessibleName('11月23日(月)、勤労感謝の日、記録なし、催事のみ')
    expect(cell('2026-11-10')).toHaveAccessibleName('11月10日(火)、記録なし、イベントなし')
  })

  it('折りたたんで見せる催事しか無い日は「催事のみ」とし、件数には数えない', () => {
    const { cell } = setup()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(cell('2026-12-10')).toHaveAccessibleName('12月10日(木)、混雑予想 空いている、催事のみ')
    expect(cell('2026-12-10')).not.toHaveTextContent('件')
  })

  it('絞り込み中は、催事も含めて条件に合う件数を出す', () => {
    const { cell } = setup({ facility: null, category: 'shop' })
    expect(cell('2026-11-29')).toHaveAccessibleName('11月29日(日)、今日、混雑予想 非常に混雑、イベント1件')
    expect(cell('2026-11-29')).toHaveTextContent('1件')
  })

  it('件数は絞り込みを反映し、混雑度はエリア全体の値のままにする', () => {
    const { cell } = setup({ facility: 'tokyo-garden-theater', category: null })
    expect(cell('2026-11-29')).toHaveAccessibleName('11月29日(日)、今日、混雑予想 非常に混雑、イベント1件')
  })

  it('前後の月に移動できる', () => {
    const { container } = setup()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(screen.getByRole('heading', { level: 2, name: '2026年12月' })).toBeInTheDocument()
    expect(container.querySelectorAll('button[data-date]')).toHaveLength(31)
    expect(container.querySelector('button[data-date="2026-12-03"]')).toHaveAttribute('data-level', '1')

    fireEvent.click(screen.getByRole('button', { name: '前の月' }))
    fireEvent.click(screen.getByRole('button', { name: '前の月' }))
    expect(screen.getByRole('heading', { level: 2, name: '2026年10月' })).toBeInTheDocument()
  })
})

describe('CalendarView: スマホ（日付を押すとシートが開く）', () => {
  it('最初は何も開いていない', () => {
    setup()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('日付を押すと、その日の混雑予想とイベントをシートに出す', () => {
    const { cell } = setup()
    fireEvent.click(cell('2026-11-30'))

    const dialog = screen.getByRole('dialog', { name: '11月30日(月)' })
    expect(within(dialog).getByText('やや混雑')).toBeInTheDocument()
    expect(within(dialog).getByText('Endless SHOCK Memories -CONTINUE-')).toBeInTheDocument()
    expect(within(dialog).getByText('開演 13:00')).toBeInTheDocument()
  })

  it('記録の無い過去の日は、「空いている」ではなく「記録なし」として開く', () => {
    const { cell } = setup()
    fireEvent.click(cell('2026-11-10'))
    const dialog = screen.getByRole('dialog', { name: '11月10日(火)' })
    expect(within(dialog).getByText('この日のイベントはありません')).toBeInTheDocument()
    expect(within(dialog).getByText('この日の記録はありません')).toBeInTheDocument()
    expect(within(dialog).queryByText('空いている')).not.toBeInTheDocument()
  })

  it('これからの日でイベントが無ければ、「空いている」として開く', () => {
    const { cell } = setup({ facility: 'ariake-arena', category: null })
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    fireEvent.click(cell('2026-12-10'))
    const dialog = screen.getByRole('dialog', { name: '12月10日(木)' })
    expect(within(dialog).getByText('空いている')).toBeInTheDocument()
    expect(within(dialog).getByText('大きなイベントの予定はありません')).toBeInTheDocument()
  })

  it('閉じるボタン・背景・Esc で閉じる', () => {
    const { cell } = setup()

    fireEvent.click(cell('2026-11-30'))
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(cell('2026-11-30'))
    fireEvent.click(screen.getByTestId('sheet-backdrop'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(cell('2026-11-30'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('シートを開いている間は背面をスクロールさせず、閉じたら戻す', () => {
    const { cell } = setup()
    fireEvent.click(cell('2026-11-30'))
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(document.body.style.overflow).toBe('')
  })

  it('「この日を日ビューで開く」で日ビューに移る', () => {
    const { cell, onOpenDate } = setup()
    fireEvent.click(cell('2026-11-30'))
    fireEvent.click(screen.getByRole('button', { name: 'この日を日ビューで開く' }))
    expect(onOpenDate).toHaveBeenCalledWith('2026-11-30')
  })
})

describe('CalendarView: 月の追従', () => {
  it('今月を表示しているときは、月が変わると新しい月に進む', () => {
    const props = { dataset: makeDataset(), filters: NO_FILTERS, layout: 'list' as const, onOpenDate: vi.fn(), onResetFilters: vi.fn() }
    const { rerender } = render(<CalendarView {...props} today="2026-11-30" />)
    expect(screen.getByRole('heading', { level: 2, name: '2026年11月' })).toBeInTheDocument()

    rerender(<CalendarView {...props} today="2026-12-01" />)
    expect(screen.getByRole('heading', { level: 2, name: '2026年12月' })).toBeInTheDocument()
  })

  it('別の月を選んでいるときは、月が変わってもその月のままにする', () => {
    const props = { dataset: makeDataset(), filters: NO_FILTERS, layout: 'list' as const, onOpenDate: vi.fn(), onResetFilters: vi.fn() }
    const { rerender } = render(<CalendarView {...props} today="2026-11-30" />)
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))

    rerender(<CalendarView {...props} today="2026-12-01" />)
    expect(screen.getByRole('heading', { level: 2, name: '2027年1月' })).toBeInTheDocument()
  })
})

describe('CalendarView: PC（横のパネルに出す）', () => {
  it('今月を開いたら、今日のイベントを最初から出す', () => {
    mockDesktop()
    setup()
    const panel = screen.getByRole('complementary', { name: '選択した日のイベント' })
    expect(within(panel).getByRole('heading', { level: 3, name: '11月29日(日)' })).toBeInTheDocument()
    expect(within(panel).getByText('COMIC CITY 東京153')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('日付を押すと、パネルの内容がその日に変わる（シートは開かない）', () => {
    mockDesktop()
    const { cell } = setup()
    fireEvent.click(cell('2026-11-30'))

    const panel = screen.getByRole('complementary', { name: '選択した日のイベント' })
    expect(within(panel).getByRole('heading', { level: 3, name: '11月30日(月)' })).toBeInTheDocument()
    expect(cell('2026-11-30')).toHaveAttribute('aria-pressed', 'true')
    expect(cell('2026-11-29')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })

  it('別の月では、日付を選ぶまで案内を出す', () => {
    mockDesktop()
    setup()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    expect(screen.getByText('日付を選ぶと、その日のイベントを表示します')).toBeInTheDocument()
  })
})
