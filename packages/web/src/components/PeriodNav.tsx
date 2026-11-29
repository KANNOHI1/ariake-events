import type { ReactNode } from 'react'
import { ChevronLeftIcon, ChevronRightIcon } from './icons'

interface Props {
  onPrev: () => void
  onNext: () => void
  prevLabel: string
  nextLabel: string
  children: ReactNode
}

const ARROW =
  'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100'

/** 「前へ ／ 見出し ／ 次へ」の共通ナビ（日・月の切り替え）。 */
export default function PeriodNav({ onPrev, onNext, prevLabel, nextLabel, children }: Props) {
  return (
    <div className="flex items-center justify-between border-b border-slate-100 bg-white px-2 py-2">
      <button type="button" onClick={onPrev} aria-label={prevLabel} className={ARROW}>
        <ChevronLeftIcon />
      </button>
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-0.5">{children}</div>
      <button type="button" onClick={onNext} aria-label={nextLabel} className={ARROW}>
        <ChevronRightIcon />
      </button>
    </div>
  )
}
