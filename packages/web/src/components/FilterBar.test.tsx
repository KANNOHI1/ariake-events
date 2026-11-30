import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NO_FILTERS, type Filters } from '../lib/urlState'
import FilterBar from './FilterBar'

const setup = (filters: Filters = NO_FILTERS, layout: 'list' | 'grid' = 'list') => {
  const onChange = vi.fn()
  const onToggleLayout = vi.fn()
  render(<FilterBar filters={filters} onChange={onChange} layout={layout} onToggleLayout={onToggleLayout} />)
  return { onChange, onToggleLayout }
}

const openPanel = () => fireEvent.click(screen.getByRole('button', { name: /絞り込み/ }))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('FilterBar', () => {
  it('最初は閉じていて、件数バッジも出さない', () => {
    setup()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByTestId('filter-count')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '解除' })).not.toBeInTheDocument()
  })

  it('開くと、5施設と7カテゴリの選択肢を出す', () => {
    setup()
    openPanel()
    const dialog = screen.getByRole('dialog', { name: '絞り込み' })
    const facilityGroup = within(dialog).getByRole('group', { name: '施設' })
    const categoryGroup = within(dialog).getByRole('group', { name: 'カテゴリ' })
    expect(within(facilityGroup).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'すべての施設',
      '有明ガーデン',
      '東京ガーデンシアター',
      '有明アリーナ',
      'TOYOTA ARENA TOKYO',
      '東京ビッグサイト',
    ])
    expect(within(categoryGroup).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'すべてのカテゴリ',
      'ライブ・公演',
      'スポーツ',
      '展示会',
      '一般イベント',
      'キッズ・体験',
      'グルメ・ショップ',
      'その他',
    ])
  })

  it('施設を選ぶと、カテゴリの選択は保ったまま通知する', () => {
    const { onChange } = setup({ facility: null, category: 'live' })
    openPanel()
    fireEvent.click(screen.getByRole('button', { name: '有明アリーナ' }))
    expect(onChange).toHaveBeenCalledWith({ facility: 'ariake-arena', category: 'live' })
  })

  it('カテゴリを選ぶと、施設の選択は保ったまま通知する', () => {
    const { onChange } = setup({ facility: 'tokyo-big-sight', category: null })
    openPanel()
    fireEvent.click(screen.getByRole('button', { name: '展示会' }))
    expect(onChange).toHaveBeenCalledWith({ facility: 'tokyo-big-sight', category: 'expo' })
  })

  it('選択中の項目を aria-pressed で示す', () => {
    setup({ facility: 'ariake-arena', category: null })
    openPanel()
    expect(screen.getByRole('button', { name: '有明アリーナ' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'すべての施設' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'すべてのカテゴリ' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('絞り込み中は、件数・内容・解除ボタンを出す', () => {
    const { onChange } = setup({ facility: 'tokyo-garden-theater', category: 'live' })
    expect(screen.getByTestId('filter-count')).toHaveTextContent('2')
    expect(screen.getByText('東京ガーデンシアター / ライブ・公演')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '解除' }))
    expect(onChange).toHaveBeenCalledWith({ facility: null, category: null })
  })

  it('スマホではシートで開き、「この条件で表示」で閉じる', () => {
    setup()
    openPanel()
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'この条件で表示' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('PC ではポップオーバーで開き、Esc と外側クリックで閉じる', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    )
    setup()

    openPanel()
    expect(screen.getByRole('dialog', { name: '絞り込み' })).not.toHaveAttribute('aria-modal')
    expect(screen.queryByRole('button', { name: 'この条件で表示' })).not.toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    openPanel()
    expect(document.body.style.overflow).toBe('') // ポップオーバーは背面のスクロールを止めない
    fireEvent.click(screen.getByRole('dialog').previousElementSibling as Element)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('表示形式（リスト／グリッド）を切り替えられる', () => {
    const { onToggleLayout } = setup(NO_FILTERS, 'list')
    fireEvent.click(screen.getByRole('button', { name: 'グリッド表示に切り替え' }))
    expect(onToggleLayout).toHaveBeenCalledOnce()
  })

  it('グリッド表示中は、リストへの切り替えボタンになる', () => {
    setup(NO_FILTERS, 'grid')
    expect(screen.getByRole('button', { name: 'リスト表示に切り替え' })).toBeInTheDocument()
  })
})
