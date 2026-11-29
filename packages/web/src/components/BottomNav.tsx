import type { ComponentType } from 'react'
import type { ViewId } from '../lib/urlState'
import { BusIcon, CalendarDayIcon, CalendarGridIcon, CalendarListIcon } from './icons'

interface Props {
  view: ViewId
  onChange: (view: ViewId) => void
}

const ITEMS: Array<{ id: ViewId; label: string; Icon: ComponentType<{ size?: number }> }> = [
  { id: 'day', label: '日', Icon: CalendarDayIcon },
  { id: 'month', label: '月', Icon: CalendarListIcon },
  { id: 'calendar', label: 'カレンダー', Icon: CalendarGridIcon },
  { id: 'transport', label: '交通', Icon: BusIcon },
]

export default function BottomNav({ view, onChange }: Props) {
  return (
    <nav
      aria-label="表示の切り替え"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-100 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-5xl justify-around px-2">
        {ITEMS.map(({ id, label, Icon }) => {
          const active = view === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-w-[4rem] flex-col items-center gap-0.5 py-2 transition-colors ${
                active ? 'text-primary-700' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Icon size={24} />
              <span className={`text-[11px] ${active ? 'font-bold' : 'font-medium'}`}>{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
