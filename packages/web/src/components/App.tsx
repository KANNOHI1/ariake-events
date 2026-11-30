'use client'

import { useCallback, useEffect, useState } from 'react'
import { formatMonthDay, tokyoDateOf, type ISODate } from '@ariake/shared'
import { useDataset } from '../lib/useDataset'
import { useNow } from '../lib/useNow'
import { NO_FILTERS, parseUrlState, serializeUrlState, type Filters, type ViewId } from '../lib/urlState'
import BottomNav from './BottomNav'
import CalendarView from './CalendarView'
import DataNotice from './DataNotice'
import DayView from './DayView'
import type { CardLayout } from './EventCard'
import FilterBar from './FilterBar'
import MonthView from './MonthView'
import SiteFooter from './SiteFooter'
import TransportView from './TransportView'

const LAYOUT_STORAGE_KEY = 'ariake-events:layout'

function readStoredLayout(): CardLayout {
  try {
    return window.localStorage.getItem(LAYOUT_STORAGE_KEY) === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

export default function App() {
  const dataset = useDataset()
  const now = useNow()
  const today = tokyoDateOf(now)

  // URL と localStorage はブラウザでしか読めないので、マウント後に反映する
  const [mounted, setMounted] = useState(false)
  const [view, setView] = useState<ViewId>('day')
  /** 表示中の日。null は「今日」に追従する（日付が変わったら自動で進む）。 */
  const [pickedDate, setPickedDate] = useState<ISODate | null>(null)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [layout, setLayout] = useState<CardLayout>('list')

  useEffect(() => {
    const initial = parseUrlState(new URLSearchParams(window.location.search))
    setView(initial.view)
    setPickedDate(initial.date)
    setFilters(initial.filters)
    setLayout(readStoredLayout())
    setMounted(true)
  }, [])

  const date = pickedDate ?? today

  // 選んでいた日が「今日」になったら（明日を見ていて日付が変わった、?date= が今日だった等）、
  // 今日への追従に戻す。固定したままだと、次に日付が変わったときに昨日の表示で止まる。
  useEffect(() => {
    if (pickedDate !== null && pickedDate === today) setPickedDate(null)
  }, [pickedDate, today])

  useEffect(() => {
    if (!mounted) return
    const query = serializeUrlState({ view, date: pickedDate === today ? null : pickedDate, filters })
    window.history.replaceState(null, '', query || window.location.pathname)
  }, [mounted, view, pickedDate, filters, today])

  const changeDate = useCallback((next: ISODate) => setPickedDate(next === today ? null : next), [today])
  const openDate = useCallback(
    (next: ISODate) => {
      changeDate(next)
      setView('day')
      window.scrollTo({ top: 0 })
    },
    [changeDate]
  )
  const changeView = useCallback((next: ViewId) => {
    setView(next)
    window.scrollTo({ top: 0 })
  }, [])
  const resetFilters = useCallback(() => setFilters(NO_FILTERS), [])
  const toggleLayout = useCallback(() => {
    setLayout((current) => {
      const next: CardLayout = current === 'list' ? 'grid' : 'list'
      try {
        window.localStorage.setItem(LAYOUT_STORAGE_KEY, next)
      } catch {
        // 保存できなくても表示の切り替えは行う
      }
      return next
    })
  }, [])

  const ready = mounted && dataset.status === 'ready'

  return (
    <div className="min-h-screen bg-white pb-24">
      <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <h1 className="text-xl font-bold tracking-tight">
            <span className="text-primary-500">有明</span>
            <span className="text-near-black">イベント</span>
          </h1>
          {mounted ? (
            <span className="rounded-full border border-primary-100 bg-primary-50 px-3 py-1 text-sm font-bold text-primary-700">
              {formatMonthDay(today)}
            </span>
          ) : null}
        </div>
      </header>

      {dataset.status === 'error' ? (
        <div role="alert" className="mx-auto max-w-md px-6 py-20 text-center">
          <p className="text-sm text-slate-700">イベント情報を読み込めませんでした。</p>
          <p className="mt-1 text-xs text-slate-500">{dataset.error}</p>
          <button
            type="button"
            onClick={dataset.reload}
            className="mt-5 rounded-full bg-near-black px-5 py-2 text-sm font-bold text-white"
          >
            再読み込み
          </button>
        </div>
      ) : !ready ? (
        <p className="py-24 text-center text-sm text-slate-500">読み込み中…</p>
      ) : (
        <>
          <div className="mx-auto max-w-5xl">
            <DataNotice dataset={dataset.dataset} now={now} />
            {view !== 'transport' ? (
              <FilterBar filters={filters} onChange={setFilters} layout={layout} onToggleLayout={toggleLayout} />
            ) : null}
          </div>

          <main className="mx-auto max-w-5xl">
            {view === 'day' ? (
              <DayView
                dataset={dataset.dataset}
                date={date}
                today={today}
                filters={filters}
                layout={layout}
                onChangeDate={changeDate}
                onResetFilters={resetFilters}
              />
            ) : null}
            {view === 'month' ? (
              <MonthView
                dataset={dataset.dataset}
                today={today}
                filters={filters}
                layout={layout}
                onOpenDate={openDate}
                onResetFilters={resetFilters}
              />
            ) : null}
            {view === 'calendar' ? (
              <CalendarView
                dataset={dataset.dataset}
                today={today}
                filters={filters}
                layout={layout}
                onOpenDate={openDate}
                onResetFilters={resetFilters}
              />
            ) : null}
            {view === 'transport' ? <TransportView now={now} holidays={dataset.dataset.holidays} /> : null}
          </main>

          <SiteFooter dataset={dataset.dataset} />
        </>
      )}

      <BottomNav view={view} onChange={changeView} />
    </div>
  )
}
