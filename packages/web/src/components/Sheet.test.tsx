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
