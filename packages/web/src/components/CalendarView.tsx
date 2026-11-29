'use client'

import { useState } from 'react'
import {
  CONGESTION_LABELS,
  WEEKDAY_LABELS,
  daysInMonth,
  formatMonthDay,
  makeISODate,
  shiftMonth,
  splitISODate,
  weekdayOf,
  type Dataset,
  type ISODate,
} from '@ariake/shared'
import { eventsOn } from '../lib/eventOrder'
import { LEVEL_STYLE } from '../lib/theme'
import { useIsDesktop } from '../lib/useIsDesktop'
import type { Filters } from '../lib/urlState'
import DayPanel from './DayPanel'
import type { CardLayout } from './EventCard'
import { CalendarIcon } from './icons'
import PeriodNav from './PeriodNav'
import Sheet from './Sheet'

interface Props {
  dataset: Dataset
  today: ISODate
  filters: Filters
  layout: CardLayout
  onOpenDate: (date: ISODate) => void
  onResetFilters: () => void
}

// 月曜始まり
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const

const dayNumberClass = (date: ISODate, isHoliday: boolean): string => {
  const weekday = weekdayOf(date)
  if (weekday === 0 || isHoliday) return 'text-rose-600'
  if (weekday === 6) return 'text-sky-700'
  return 'text-slate-700'
}

export default function CalendarView({ dataset, today, filters, layout, onOpenDate, onResetFilters }: Props) {
  const current = splitISODate(today)
  const [shown, setShown] = useState({ year: current.year, month: current.month })
  const [selected, setSelected] = useState<ISODate | null>(null)
  const isDesktop = useIsDesktop()

  const firstDate = makeISODate(shown.year, shown.month, 1) as ISODate
  const leadingBlanks = (weekdayOf(firstDate) + 6) % 7
  const dates = Array.from(
    { length: daysInMonth(shown.year, shown.month) },
    (_, index) => makeISODate(shown.year, shown.month, index + 1) as ISODate
  )

  const move = (delta: number) => {
    setShown((value) => shiftMonth(value.year, value.month, delta))
    setSelected(null)
  }

  // PC では横にパネルを常設する。何も選んでいなければ、今月なら今日を出す。
  const isCurrentMonth = shown.year === current.year && shown.month === current.month
  const panelDate = selected ?? (isDesktop && isCurrentMonth ? today : null)

  const panel = (date: ISODate) => (
    <DayPanel dataset={dataset} date={date} today={today} filters={filters} layout={layout} onResetFilters={onResetFilters} compact />
  )
  const openDayLink = (date: ISODate) => (
    <button type="button" onClick={() => onOpenDate(date)} className="font-medium text-primary-700 underline underline-offset-2">
      この日を日ビューで開く
    </button>
  )

  return (
    <div>
      <PeriodNav onPrev={() => move(-1)} onNext={() => move(1)} prevLabel="前の月" nextLabel="次の月">
        <h2 className="text-base font-bold text-near-black">
          {shown.year}年{shown.month}月
        </h2>
      </PeriodNav>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="p-4">
          <div className="grid grid-cols-7 pb-1 text-center text-xs font-medium" aria-hidden="true">
            {WEEKDAY_ORDER.map((weekday) => (
              <div key={weekday} className={weekday === 0 ? 'text-rose-600' : weekday === 6 ? 'text-sky-700' : 'text-slate-500'}>
                {WEEKDAY_LABELS[weekday]}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leadingBlanks }, (_, index) => (
              <div key={`blank-${index}`} />
            ))}
            {dates.map((date) => {
              const stat = dataset.days[date]
              const level = stat?.level ?? 0
              const count = eventsOn(dataset.events, date, filters).main.length
              const holiday = dataset.holidays[date]
              const isToday = date === today
              const isSelected = date === panelDate
              const label = [
                formatMonthDay(date),
                holiday,
                isToday ? '今日' : null,
                `混雑予想 ${CONGESTION_LABELS[level]}`,
                count > 0 ? `イベント${count}件` : 'イベントなし',
              ]
                .filter(Boolean)
                .join('、')

              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => setSelected(date)}
                  aria-label={label}
                  aria-pressed={isSelected}
                  data-date={date}
                  data-level={level}
                  className={`flex min-h-[4rem] flex-col items-center gap-1 rounded-xl p-1 transition-colors lg:min-h-[5.5rem] ${
                    stat ? LEVEL_STYLE[level].soft : 'bg-slate-50'
                  } ${isSelected ? 'ring-2 ring-primary-500' : 'hover:ring-2 hover:ring-slate-300'}`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      isToday ? 'bg-primary-500 text-white' : dayNumberClass(date, Boolean(holiday))
                    }`}
                  >
                    {splitISODate(date).day}
                  </span>
                  {level > 0 ? (
                    <>
                      <span className={`h-1.5 w-6 rounded-full ${LEVEL_STYLE[level].bar}`} aria-hidden="true" />
                      <span className={`hidden text-[11px] font-bold leading-tight lg:block ${LEVEL_STYLE[level].text}`}>
                        {CONGESTION_LABELS[level]}
                      </span>
                    </>
                  ) : null}
                  {count > 0 ? <span className="text-[10px] leading-tight text-slate-600">{count}件</span> : null}
                </button>
              )
            })}
          </div>

          <ul className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-slate-600" aria-label="混雑予想の凡例">
            {([0, 1, 2, 3] as const).map((level) => (
              <li key={level} className="flex items-center gap-1">
                <span className={`h-2.5 w-2.5 rounded-sm ${LEVEL_STYLE[level].bar}`} aria-hidden="true" />
                {CONGESTION_LABELS[level]}
              </li>
            ))}
          </ul>
        </div>

        {isDesktop ? (
          <aside className="border-l border-slate-100 p-4" aria-label="選択した日のイベント">
            {panelDate ? (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-bold text-near-black">{formatMonthDay(panelDate)}</h3>
                  <span className="text-xs">{openDayLink(panelDate)}</span>
                </div>
                {panel(panelDate)}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-16 text-slate-400">
                <CalendarIcon size={32} />
                <p className="text-sm">日付を選ぶと、その日のイベントを表示します</p>
              </div>
            )}
          </aside>
        ) : null}
      </div>

      {!isDesktop && selected ? (
        <Sheet open onClose={() => setSelected(null)} title={formatMonthDay(selected)} subtitle={openDayLink(selected)}>
          {panel(selected)}
        </Sheet>
      ) : null}
    </div>
  )
}
