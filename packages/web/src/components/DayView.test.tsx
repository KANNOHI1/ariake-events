import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TODAY, makeDataset } from '../test/fixtures'
import { NO_FILTERS, type Filters } from '../lib/urlState'
import DayView from './DayView'

const setup = (date = TODAY, filters: Filters = NO_FILTERS) => {
  const onChangeDate = vi.fn()
  const onResetFilters = vi.fn()
  render(
    <DayView
      dataset={makeDataset()}
      date={date}
      today={TODAY}
      filters={filters}
      layout="list"
      onChangeDate={onChangeDate}
      onResetFilters={onResetFilters}
    />
  )
  return { onChangeDate, onResetFilters }
}

const titles = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)

describe('DayView: 今日', () => {
  it('日付と「今日」を見出しに出す', () => {
    setup()
    expect(screen.getByRole('heading', { level: 2, name: '11月29日(日)' })).toBeInTheDocument()
    expect(screen.getByText('今日')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '今日に戻る' })).not.toBeInTheDocument()
  })

  it('開催中の公演（昨日始まった複数日公演を含む）を、ライブ → 一般イベントの順に出す', () => {
    setup()
    expect(titles()).toEqual([
      'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
      'Endless SHOCK Memories -CONTINUE-',
      'COMIC CITY 東京153',
      '2026 P1Harmony ASIA STAGE [BE UNIQUE] IN JAPAN', // 中止公演は最後
    ])
  })

  it('その日の混雑予想と施設別の内訳を出す', () => {
    setup()
    const summary = screen.getByRole('region', { name: 'この日の混雑予想' })
    expect(within(summary).getByText('非常に混雑')).toBeInTheDocument()
    expect(within(summary).getByText('約6.3万人')).toBeInTheDocument()
    // 多い順: ビッグサイト 2.4万 → ガーデンシアター 1.4万 → 有明アリーナ 1.4万 → …
    expect(within(summary).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'ビッグサイト2.4万人',
      'ガーデンシアター1.4万人',
      '有明アリーナ1.4万人',
      'TOYOTA ARENA9,000人',
      '有明ガーデン2,000人',
    ])
  })

  it('有明ガーデンの長期キャンペーンは折りたたみ、押すと開く', () => {
    setup()
    const toggle = screen.getByRole('button', { name: /有明ガーデンの催事（1件）/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('有明ガーデンで、みんなで乾杯！')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('有明ガーデンで、みんなで乾杯！')).toBeInTheDocument()
  })
})

describe('DayView: 日付の移動', () => {
  it('前の日・次の日に移動できる（月またぎも）', () => {
    const { onChangeDate } = setup('2026-11-30')
    fireEvent.click(screen.getByRole('button', { name: '次の日' }))
    expect(onChangeDate).toHaveBeenLastCalledWith('2026-12-01')
    fireEvent.click(screen.getByRole('button', { name: '前の日' }))
    expect(onChangeDate).toHaveBeenLastCalledWith('2026-11-29')
  })

  it('今日以外を表示中は「今日に戻る」を出す', () => {
    const { onChangeDate } = setup('2026-12-06')
    expect(screen.queryByText('今日')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '今日に戻る' }))
    expect(onChangeDate).toHaveBeenCalledWith(TODAY)
  })

  it('その日の公演と、その日の時刻を出す', () => {
    setup('2026-11-30')
    expect(titles()).toEqual(['Endless SHOCK Memories -CONTINUE-'])
    expect(screen.getByText('開演 13:00')).toBeInTheDocument()
    expect(screen.getByText('11/28〜11/30・3日目')).toBeInTheDocument()
    expect(screen.getByText('やや混雑')).toBeInTheDocument()
  })

  it('祝日の名前を出す', () => {
    setup('2026-11-23')
    expect(screen.getByText('勤労感謝の日')).toBeInTheDocument()
  })
})

describe('DayView: イベントの無い日', () => {
  it('その旨と「空いている」を出す', () => {
    setup('2026-12-10', { facility: 'ariake-arena', category: null })
    expect(screen.getByText('空いている')).toBeInTheDocument()
    expect(screen.getByText('大きなイベントの予定はありません')).toBeInTheDocument()
  })

  it('絞り込みが無ければ、解除ボタンは出さない', () => {
    // 12/1 はキャンペーンだけ（折りたたみ）なので、空ではない
    setup('2026-12-01')
    expect(screen.queryByText('この日のイベントはありません')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /有明ガーデンの催事（1件）/ })).toBeInTheDocument()
  })

  it('絞り込みで0件になったら、解除ボタンを出す', () => {
    const { onResetFilters } = setup(TODAY, { facility: null, category: 'sports' })
    expect(screen.getByText('条件に合うイベントはありません')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '絞り込みを解除' }))
    expect(onResetFilters).toHaveBeenCalledOnce()
  })

  it('絞り込み中でも、混雑予想はエリア全体の値を出す', () => {
    setup(TODAY, { facility: 'tokyo-garden-theater', category: null })
    expect(titles()).toEqual(['Endless SHOCK Memories -CONTINUE-'])
    expect(screen.getByText('非常に混雑')).toBeInTheDocument()
    expect(screen.getByText('約6.3万人')).toBeInTheDocument()
  })
})
