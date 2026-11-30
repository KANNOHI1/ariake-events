'use client'

import { addDays, formatMonthDay, type Dataset, type ISODate } from '@ariake/shared'
import type { Filters } from '../lib/urlState'
import DayPanel from './DayPanel'
import type { CardLayout } from './EventCard'
import PeriodNav from './PeriodNav'

interface Props {
  dataset: Dataset
  date: ISODate
  today: ISODate
  filters: Filters
  layout: CardLayout
  onChangeDate: (date: ISODate) => void
  onResetFilters: () => void
}

const PILL = 'rounded-full px-2.5 py-0.5 text-xs font-bold'

export default function DayView({ dataset, date, today, filters, layout, onChangeDate, onResetFilters }: Props) {
  const isToday = date === today
  const holiday = dataset.holidays[date]

  return (
    <div>
      <PeriodNav
        onPrev={() => onChangeDate(addDays(date, -1))}
        onNext={() => onChangeDate(addDays(date, 1))}
        prevLabel="前の日"
        nextLabel="次の日"
      >
        <h2 className="text-base font-bold text-near-black">{formatMonthDay(date)}</h2>
        {holiday ? <span className="text-xs font-medium text-rose-600">{holiday}</span> : null}
        {isToday ? (
          <span className={`${PILL} bg-primary-50 text-primary-700`}>今日</span>
        ) : (
          <button
            type="button"
            onClick={() => onChangeDate(today)}
            className={`${PILL} bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200`}
          >
            今日に戻る
          </button>
        )}
      </PeriodNav>

      <div className="p-4">
        <DayPanel dataset={dataset} date={date} today={today} filters={filters} layout={layout} onResetFilters={onResetFilters} />
      </div>
    </div>
  )
}
