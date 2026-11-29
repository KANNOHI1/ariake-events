'use client'

import { useState } from 'react'
import { eachDay, formatMonthDay, monthRange, shiftMonth, splitISODate, type Dataset, type ISODate } from '@ariake/shared'
import { buildAgenda, eventsOn, isAmbient, type AgendaDay } from '../lib/eventOrder'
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

/** 新しく始まるイベントが無くても、この混雑度以上の日は予定表に行を出す */
const NOTABLE_LEVEL = 2

/**
 * 月ごとの予定表。イベントは開始日の下に1回だけ載せる。
 * 今月は今日から先を表示する（過ぎた日は「月初から表示」で出せる）。
 */
export default function MonthView({ dataset, today, filters, layout, onOpenDate, onResetFilters }: Props) {
  const current = splitISODate(today)
  /** 表示する月。null は「今月」に追従する（月が変わったら自動で進む）。 */
  const [picked, setPicked] = useState<{ year: number; month: number } | null>(null)
  const [showPast, setShowPast] = useState(false)

  const shown = picked ?? { year: current.year, month: current.month }
  const range = monthRange(shown.year, shown.month)
  const isCurrentMonth = shown.year === current.year && shown.month === current.month
  const start = isCurrentMonth && !showPast ? today : range.start
  const filtered = hasActiveFilters(filters)

  const agenda = buildAgenda(dataset.events, start, range.end, filters)
  // 絞り込みが無いときは、新しく始まるイベントが無い日でも、混雑する日は行を出す
  //（3日間の展示会の2日目・3日目などが、予定表から見えなくならないように）。
  const startDates = new Set(agenda.map((day) => day.date))
  const notableDays: AgendaDay[] = filtered
    ? []
    : eachDay(start, range.end)
        .filter((date) => !startDates.has(date) && (dataset.days[date]?.level ?? 0) >= NOTABLE_LEVEL)
        .map((date) => ({ date, events: [] }))
  const days = [...agenda, ...notableDays].sort((a, b) => a.date.localeCompare(b.date))

  const move = (delta: number) => {
    const next = shiftMonth(shown.year, shown.month, delta)
    setPicked(next.year === current.year && next.month === current.month ? null : next)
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

      {days.length === 0 ? (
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
          {days.map((day) => {
            const stat = dataset.days[day.date]
            const holiday = dataset.holidays[day.date]
            const ongoing = day.events.length === 0 ? eventsOn(dataset.events, day.date, filters).main.length : 0
            return (
              <section key={day.date} aria-label={formatMonthDay(day.date)}>
                {/* 見出し行全体を押せるようにする（ボタンの当たり判定を ::after で行全体に広げる） */}
                <div className="group relative mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="text-base font-bold text-near-black">
                    <button type="button" onClick={() => onOpenDate(day.date)} className="after:absolute after:inset-0">
                      {formatMonthDay(day.date)}
                    </button>
                    {day.date === today ? <span className="ml-1.5 text-sm text-primary-700">今日</span> : null}
                  </h3>
                  {holiday ? <span className="text-xs font-medium text-rose-600">{holiday}</span> : null}
                  {day.date >= today || stat ? <CongestionBadge level={stat?.level ?? 0} size="sm" /> : null}
                  {stat ? <span className="text-xs text-slate-500">想定 {formatVisitors(stat.visitors)}</span> : null}
                  <ChevronRightIcon size={16} className="ml-auto text-slate-400 transition-transform group-hover:translate-x-0.5" />
                </div>
                {day.events.length > 0 ? (
                  <EventGroups
                    main={day.events.filter((event) => !isAmbient(event))}
                    ambient={day.events.filter(isAmbient)}
                    today={today}
                    date={day.date}
                    layout={layout}
                    context="agenda"
                  />
                ) : (
                  <p className="rounded-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
                    この日に始まるイベントはありません（開催中のイベント {ongoing}件）
                  </p>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
