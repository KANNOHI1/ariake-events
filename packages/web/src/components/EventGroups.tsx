'use client'

import { useState } from 'react'
import type { EventRecord, ISODate } from '@ariake/shared'
import EventCard, { type CardLayout } from './EventCard'
import { ChevronDownIcon } from './icons'

interface Props {
  /** 主要なイベント（影響の大きい順） */
  main: EventRecord[]
  /** 折りたたんで見せる催事（有明ガーデンのキャンペーン・販売会など） */
  ambient: EventRecord[]
  today: ISODate
  date: ISODate
  layout: CardLayout
  context?: 'day' | 'agenda'
  /** パネル内など幅の狭い場所では1列にする */
  compact?: boolean
}

export const gridClassOf = (layout: CardLayout, compact = false): string => {
  if (compact) return layout === 'grid' ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'
  return layout === 'grid'
    ? 'grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4'
    : 'grid grid-cols-1 gap-3 lg:grid-cols-2'
}

/** その日のイベント一覧。人出に影響しない催事は末尾に折りたたむ。 */
export default function EventGroups({ main, ambient, today, date, layout, context = 'day', compact = false }: Props) {
  const [expanded, setExpanded] = useState(false)
  const gridClass = gridClassOf(layout, compact)

  return (
    <div className="space-y-3">
      {main.length > 0 ? (
        <div className={gridClass}>
          {main.map((event) => (
            <EventCard key={event.id} event={event} today={today} date={date} context={context} layout={layout} compact={compact} />
          ))}
        </div>
      ) : null}

      {ambient.length > 0 ? (
        <div>
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            className="flex w-full items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-left text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100"
          >
            <span>有明ガーデンの催事（{ambient.length}件）</span>
            <ChevronDownIcon size={18} className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
          {expanded ? (
            <div className={`mt-3 ${gridClass}`}>
              {ambient.map((event) => (
                <EventCard key={event.id} event={event} today={today} date={date} context={context} layout={layout} compact={compact} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
