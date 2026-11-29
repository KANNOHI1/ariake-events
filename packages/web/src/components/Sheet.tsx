'use client'

import { useEffect, useId, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon } from './icons'

interface Props {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** タイトルの下に添える補足 */
  subtitle?: ReactNode
}

const DISMISS_DISTANCE = 80
const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * モーダル。スマホでは画面下からのシート、広い画面では中央のダイアログになる。
 * 閉じ方: 背景をタップ / 閉じるボタン / Esc / 見出し部分を下にスワイプ。
 */
export default function Sheet({ open, onClose, title, subtitle, children }: Props) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const dragStartY = useRef<number | null>(null)
  const [dragY, setDragY] = useState(0)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      // Tab での移動をダイアログの中で循環させる（背面の要素にフォーカスを逃がさない）
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return
      const active = document.activeElement
      if (event.shiftKey && (active === first || active === panelRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previouslyFocused?.focus?.()
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open) setDragY(0)
  }, [open])

  if (!open) return null

  const onTouchStart = (event: TouchEvent) => {
    dragStartY.current = event.touches[0]?.clientY ?? null
  }
  const onTouchMove = (event: TouchEvent) => {
    if (dragStartY.current === null) return
    setDragY(Math.max(0, (event.touches[0]?.clientY ?? 0) - dragStartY.current))
  }
  const onTouchEnd = () => {
    const shouldClose = dragY > DISMISS_DISTANCE
    dragStartY.current = null
    setDragY(0)
    if (shouldClose) onClose()
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4">
      <div data-testid="sheet-backdrop" className="absolute inset-0 bg-slate-950/45" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex max-h-[88dvh] w-full flex-col rounded-t-3xl bg-white shadow-card-hover outline-none sm:max-w-lg sm:rounded-3xl"
        style={{
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: dragY > 0 ? 'none' : 'transform 0.2s ease',
        }}
      >
        <div
          className="shrink-0 touch-none px-5 pb-3 pt-2"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300 sm:hidden" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-bold leading-snug text-near-black">
                {title}
              </h2>
              {subtitle ? <div className="mt-0.5 text-xs text-slate-500">{subtitle}</div> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="-mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
            >
              <CloseIcon />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>,
    document.body
  )
}
