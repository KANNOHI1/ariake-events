'use client'

import { useState } from 'react'
import { formatMonthDay, monthRange, shiftMonth, splitISODate, type Dataset, type ISODate } from '@ariake/shared'
import { buildAgenda, isAmbient } from '../lib/eventOrder'
import { formatVisitors } from '../lib/format'
import { hasActiveFilters, type Filters } from '../lib/urlState'
import CongestionBadge from './CongestionBadge'
import type { CardLayout } from './EventCard'
import EventGroups from './EventGroups'
import { ChevronRightIcon } from './icons'
import PeriodNav from './PeriodNav'

interface Props {
  dataset: Dataset
  today: ISODate
  filters: Filters
  layout: CardLayout
  /** 日付の見出しを押したとき（その日の日ビューを開く） */
  onOpenDate: (date: ISODate) => void
  onResetFilters: () => void
}

/**
 * 月ごとの予定表。イベントは開始日の下に1回だけ載せる。
 * 今月は今日から先を表示する（過ぎた日は「月初から表示」で出せる）。
 */
export default function MonthView({ dataset, today, filters, layout, onOpenDate, onResetFilters }: Props) {
  const current = splitISODate(today)
  const [shown, setShown] = useState({ year: current.year, month: current.month })
  const [showPast, setShowPast] = useState(false)

  const range = monthRange(shown.year, shown.month)
  const isCurrentMonth = shown.year === current.year && shown.month === current.month
  const start = isCurrentMonth && !showPast ? today : range.start
  const agenda = buildAgenda(dataset.events, start, range.end, filters)
  const filtered = hasActiveFilters(filters)

  const move = (delta: number) => {
    setShown((value) => shiftMonth(value.year, value.month, delta))
    setShowPast(false)
  }

  return (
    <div>
      <PeriodNav onPrev={() => move(-1)} onNext={() => move(1)} prevLabel="前の月" nextLabel="次の月">
        <h2 className="text-base font-bold text-near-black">
          {shown.year}年{shown.month}月
        </h2>
        {isCurrentMonth && today !== range.start ? (
          <button
            type="button"
            onClick={() => setShowPast((value) => !value)}
            className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200"
          >
            {showPast ? '今日から表示' : '月初から表示'}
          </button>
        ) : null}
      </PeriodNav>

      {agenda.length === 0 ? (
        <div className="py-16 text-center text-sm text-slate-500">
          <p>{filtered ? '条件に合うイベントはありません' : `${shown.year}年${shown.month}月のイベントはまだ発表されていません`}</p>
          {filtered ? (
            <button type="button" onClick={onResetFilters} className="mt-3 font-medium text-primary-700 underline underline-offset-2">
              絞り込みを解除
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-6 p-4">
          {agenda.map((day) => {
            const stat = dataset.days[day.date]
            const holiday = dataset.holidays[day.date]
            return (
              <section key={day.date} aria-label={formatMonthDay(day.date)}>
                <button
                  type="button"
                  onClick={() => onOpenDate(day.date)}
                  className="group mb-2 flex w-full flex-wrap items-center gap-x-2 gap-y-1 text-left"
                >
                  <h3 className="text-base font-bold text-near-black">
                    {formatMonthDay(day.date)}
                    {day.date === today ? <span className="ml-1.5 text-sm text-primary-700">今日</span> : null}
                  </h3>
                  {holiday ? <span className="text-xs font-medium text-rose-600">{holiday}</span> : null}
                  <CongestionBadge level={stat?.level ?? 0} size="sm" />
                  {stat ? <span className="text-xs text-slate-500">想定 {formatVisitors(stat.visitors)}</span> : null}
                  <ChevronRightIcon size={16} className="ml-auto text-slate-400 transition-transform group-hover:translate-x-0.5" />
                </button>
                <EventGroups
                  main={day.events.filter((event) => !isAmbient(event))}
                  ambient={day.events.filter(isAmbient)}
                  today={today}
                  date={day.date}
                  layout={layout}
                  context="agenda"
                />
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
