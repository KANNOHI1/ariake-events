import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import Sheet from './Sheet'

function Harness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        開く
      </button>
      <Sheet
        open={open}
        onClose={() => {
          onClose()
          setOpen(false)
        }}
        title="見出し"
      >
        <a href="https://example.com/1">リンク1</a>
        <button type="button">最後のボタン</button>
      </Sheet>
    </>
  )
}

const open = () => fireEvent.click(screen.getByRole('button', { name: '開く' }))

describe('Sheet', () => {
  it('閉じている間は何も描画しない', () => {
    render(<Harness />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('開くと、見出しで名前の付いたモーダルになり、フォーカスが中に移る', () => {
    render(<Harness />)
    open()
    const dialog = screen.getByRole('dialog', { name: '見出し' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveFocus()
  })

  it('閉じたら、開く前にフォーカスがあった要素に戻す', () => {
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: '開く' })
    trigger.focus()
    open()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('Tab での移動をダイアログの中で循環させる', () => {
    render(<Harness />)
    open()
    const closeButton = screen.getByRole('button', { name: '閉じる' })
    const lastButton = screen.getByRole('button', { name: '最後のボタン' })

    lastButton.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(closeButton).toHaveFocus()

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(lastButton).toHaveFocus()
  })

  it('親が再描画されても、フォーカスを奪い直さない（1分ごとの時刻更新で入力位置が飛ばない）', () => {
    function Ticking() {
      const [tick, setTick] = useState(0)
      return (
        <>
          <button type="button" onClick={() => setTick((value) => value + 1)}>
            再描画 {tick}
          </button>
          {/* onClose は描画のたびに新しい関数になる */}
          <Sheet open onClose={() => {}} title="見出し">
            <button type="button">中のボタン</button>
          </Sheet>
        </>
      )
    }
    render(<Ticking />)
    const inner = screen.getByRole('button', { name: '中のボタン' })
    inner.focus()
    fireEvent.click(screen.getByRole('button', { name: /再描画/ }))
    expect(inner).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')
  })

  describe('シートを重ねて開いたとき', () => {
    function Nested() {
      const [outer, setOuter] = useState(true)
      const [inner, setInner] = useState(false)
      return (
        <Sheet open={outer} onClose={() => setOuter(false)} title="外側">
          <button type="button" onClick={() => setInner(true)}>
            内側を開く
          </button>
          <Sheet open={inner} onClose={() => setInner(false)} title="内側">
            <p>内側の内容</p>
          </Sheet>
        </Sheet>
      )
    }
    const openInner = () => fireEvent.click(screen.getByRole('button', { name: '内側を開く' }))

    it('Esc は手前のシートだけを閉じる', () => {
      render(<Nested />)
      openInner()
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: '内側' })).not.toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: '外側' })).toBeInTheDocument()

      fireEvent.keyDown(document, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('すべて閉じたら、背面のスクロールが元に戻る', () => {
      render(<Nested />)
      openInner()
      expect(document.body.style.overflow).toBe('hidden')

      fireEvent.keyDown(document, { key: 'Escape' })
      expect(document.body.style.overflow).toBe('hidden') // 外側がまだ開いている
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(document.body.style.overflow).toBe('')
    })

    it('外側から先に閉じても、背面のスクロールが元に戻る', () => {
      const { unmount } = render(<Nested />)
      openInner()
      unmount()
      expect(document.body.style.overflow).toBe('')
    })
  })

  it('スワイプが中断されたら（着信など）、元の位置に戻して閉じない', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    open()
    const handle = screen.getByRole('heading', { name: '見出し' }).closest('.touch-none') as HTMLElement

    fireEvent.touchStart(handle, { touches: [{ clientY: 100 }] })
    fireEvent.touchMove(handle, { touches: [{ clientY: 260 }] })
    fireEvent.touchCancel(handle)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog').style.transform).toBe('')
  })

  it('見出し部分を下に大きくスワイプすると閉じる', () => {
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    open()
    const handle = screen.getByRole('heading', { name: '見出し' }).closest('.touch-none') as HTMLElement

    fireEvent.touchStart(handle, { touches: [{ clientY: 100 }] })
    fireEvent.touchMove(handle, { touches: [{ clientY: 140 }] })
    fireEvent.touchEnd(handle)
    expect(onClose).not.toHaveBeenCalled() // 40px では閉じない

    fireEvent.touchStart(handle, { touches: [{ clientY: 100 }] })
    fireEvent.touchMove(handle, { touches: [{ clientY: 220 }] })
    fireEvent.touchEnd(handle)
    expect(onClose).toHaveBeenCalledOnce()
  })
})
