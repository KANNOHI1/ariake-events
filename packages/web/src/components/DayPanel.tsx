'use client'

import type { Dataset, ISODate } from '@ariake/shared'
import { eventsOn } from '../lib/eventOrder'
import { hasActiveFilters, type Filters } from '../lib/urlState'
import DaySummary from './DaySummary'
import type { CardLayout } from './EventCard'
import EventGroups from './EventGroups'

interface Props {
  dataset: Dataset
  date: ISODate
  today: ISODate
  filters: Filters
  layout: CardLayout
  onResetFilters: () => void
  compact?: boolean
}

/** 1日分の表示: 混雑予想 + その日のイベント一覧。日ビューとカレンダーの両方で使う。 */
export default function DayPanel({ dataset, date, today, filters, layout, onResetFilters, compact = false }: Props) {
  const { main, ambient } = eventsOn(dataset.events, date, filters)
  const isEmpty = main.length === 0 && ambient.length === 0
  const filtered = hasActiveFilters(filters)

  return (
    <div className="space-y-3">
      <DaySummary stat={dataset.days[date]} isPast={date < today} />

      {isEmpty ? (
        <div className="py-10 text-center text-sm text-slate-500">
          <p>{filtered ? '条件に合うイベントはありません' : 'この日のイベントはありません'}</p>
          {filtered ? (
            <button type="button" onClick={onResetFilters} className="mt-3 font-medium text-primary-700 underline underline-offset-2">
              絞り込みを解除
            </button>
          ) : null}
        </div>
      ) : (
        // key: 日付が変わったら、折りたたみの開閉状態を初期化する
        <EventGroups key={date} main={main} ambient={ambient} today={today} date={date} layout={layout} compact={compact} />
      )}
    </div>
  )
}
