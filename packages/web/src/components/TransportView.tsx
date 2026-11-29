'use client'

import dynamic from 'next/dynamic'
import { useMemo, useState } from 'react'
import { tokyoDateOf, tokyoTimeOf, type ISODate } from '@ariake/shared'
import { timetable, type RouteData, type TabGroup } from '../data/timetable'
import { DAY_TYPE_LABELS, filterUpcoming, getDayType, getSchedule } from '../lib/transport'
import { ChevronDownIcon } from './icons'
import type { MapFilter } from './MapView'

const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-slate-400">地図を読み込み中…</div>,
})

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

const ROUTE_LOGOS: Record<string, string> = {
  りんかい線: `${BASE_PATH}/transport/rinkai.svg`,
  ゆりかもめ: `${BASE_PATH}/transport/yurikamome.svg`,
  都バス: `${BASE_PATH}/transport/toei.svg`,
  海01: `${BASE_PATH}/transport/toei.svg`,
  '都05-2': `${BASE_PATH}/transport/toei.svg`,
  東16: `${BASE_PATH}/transport/toei.svg`,
  BRT: `${BASE_PATH}/transport/brt.png`,
}

const TABS: Array<{ key: TabGroup; label: string }> = [
  { key: 'rail', label: '鉄道' },
  { key: 'brt', label: 'BRT' },
  { key: 'bus', label: 'バス' },
]

const MODES = [
  { key: 'schedule', label: '時刻表' },
  { key: 'map', label: 'マップ' },
] as const

const MAP_FILTERS: Array<{ key: MapFilter; label: string }> = [
  { key: 'all', label: '全て' },
  { key: 'rail', label: '鉄道' },
  { key: 'brt', label: 'BRT' },
  { key: 'bus', label: 'バス' },
]

/** 1路線あたり、直近の何本を表示するか */
const VISIBLE_DEPARTURES = 6

type Mode = (typeof MODES)[number]['key']
type DirectionWithUpcoming = RouteData['directions'][number] & { upcoming: string[] }
type RouteWithUpcoming = Omit<RouteData, 'directions'> & { directions: DirectionWithUpcoming[] }

function RouteCard({ route }: { route: RouteWithUpcoming }) {
  const [stopsOpen, setStopsOpen] = useState(false)
  const logo = ROUTE_LOGOS[route.name]
  const remaining = Math.max(0, ...route.directions.map((direction) => direction.upcoming.length))
  const rows = Math.min(remaining, VISIBLE_DEPARTURES)
  const columns = { gridTemplateColumns: `repeat(${route.directions.length}, minmax(0, 1fr))` }

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        {logo ? <img src={logo} alt="" className="h-7 w-7 flex-none object-contain" /> : null}
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-near-black">{route.name}</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            <span>{route.station}</span>
            <span aria-hidden="true"> ・ </span>
            <span>{`徒歩${route.walkMinutes}分`}</span>
          </p>
        </div>
      </header>

      {remaining === 0 ? (
        <p className="px-4 py-5 text-center text-sm text-slate-500">本日の運行は終了しました</p>
      ) : (
        <div>
          <div className="grid border-b border-slate-100 bg-slate-50" style={columns}>
            {route.directions.map((direction, index) => (
              <div
                key={direction.label}
                className={`px-3 py-2 text-center text-xs font-medium text-slate-600 ${index > 0 ? 'border-l border-slate-200' : ''}`}
              >
                {direction.label}
              </div>
            ))}
          </div>
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className={`grid ${row % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}`} style={columns}>
              {route.directions.map((direction, index) => (
                <div
                  key={direction.label}
                  className={`px-3 py-2 text-center text-sm tabular-nums text-slate-800 ${index > 0 ? 'border-l border-slate-100' : ''}`}
                >
                  {direction.upcoming[row] ?? ''}
                </div>
              ))}
            </div>
          ))}
          {remaining > rows ? (
            <p className="border-t border-slate-100 px-4 py-2 text-center text-xs text-slate-500">{`ほか ${remaining - rows} 本`}</p>
          ) : null}
        </div>
      )}

      <div className="border-t border-slate-100 px-4 py-3">
        <button
          type="button"
          onClick={() => setStopsOpen((value) => !value)}
          aria-expanded={stopsOpen}
          className="flex items-center gap-1 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900"
        >
          停留所一覧を見る
          <ChevronDownIcon size={14} className={`transition-transform ${stopsOpen ? 'rotate-180' : ''}`} />
        </button>
        {stopsOpen ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {route.stops.map((stop) => (
              <li
                key={stop}
                className={
                  stop.includes('★')
                    ? 'rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-xs text-orange-700'
                    : 'rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600'
                }
              >
                {stop}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  )
}

interface Props {
  now: Date
  holidays: Readonly<Record<ISODate, string>>
}

export default function TransportView({ now, holidays }: Props) {
  const [mode, setMode] = useState<Mode>('schedule')
  const [activeTab, setActiveTab] = useState<TabGroup>('rail')
  const [mapFilter, setMapFilter] = useState<MapFilter>('all')

  // 端末のタイムゾーンに関係なく、日本時間で判定する
  const currentTime = tokyoTimeOf(now)
  const dayType = getDayType(tokyoDateOf(now), holidays)

  const routes = useMemo<RouteWithUpcoming[]>(
    () =>
      timetable
        .filter((route) => route.tabGroup === activeTab)
        .map((route) => ({
          ...route,
          directions: route.directions.map((direction) => ({
            ...direction,
            upcoming: filterUpcoming(getSchedule(direction, dayType), currentTime),
          })),
        })),
    [activeTab, dayType, currentTime]
  )

  return (
    <div className="flex flex-col">
      <div className="px-4 pb-2 pt-4">
        <div className="flex rounded-xl bg-slate-100 p-1">
          {MODES.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setMode(entry.key)}
              aria-pressed={mode === entry.key}
              className={`flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                mode === entry.key ? 'bg-white text-near-black shadow-sm' : 'text-slate-600'
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'schedule' ? (
        <>
          <p className="px-4 pb-2 text-xs text-slate-500">{`${currentTime} 現在・${DAY_TYPE_LABELS[dayType]}`}</p>
          <div className="flex border-b border-slate-200 px-4" role="tablist" aria-label="交通手段">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`border-b-2 px-5 py-2.5 text-sm font-medium transition-colors ${
                  activeTab === tab.key ? 'border-primary-500 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="grid gap-4 px-4 py-4 lg:grid-cols-2">
            {routes.map((route) => (
              <RouteCard key={`${route.name}-${route.station}`} route={route} />
            ))}
          </div>
          <p className="px-4 pb-2 text-xs leading-relaxed text-slate-500">
            時刻表は2026年4月時点の通常ダイヤです。ダイヤ改正・臨時ダイヤ・遅延は反映していません。正確な時刻は各社の公式サイトで確認してください。
          </p>
        </>
      ) : (
        // isolate: 地図ライブラリの重なり順（z-index 400〜1000）をこの枠の中に閉じ込め、
        // 固定ヘッダーや下部ナビの上に地図がかぶらないようにする
        <div className="relative isolate px-4 pb-4" style={{ height: 'min(70vh, 560px)' }}>
          <div className="absolute left-1/2 top-4 z-[1000] flex -translate-x-1/2 rounded-full bg-white/95 p-1 shadow-lg ring-1 ring-slate-200">
            {MAP_FILTERS.map((filter) => (
              <button
                key={filter.key}
                type="button"
                onClick={() => setMapFilter(filter.key)}
                aria-pressed={mapFilter === filter.key}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  mapFilter === filter.key ? 'bg-near-black text-white' : 'text-slate-600'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <div className="h-full overflow-hidden rounded-2xl border border-slate-200">
            <MapView routes={timetable} activeFilter={mapFilter} />
          </div>
        </div>
      )}
    </div>
  )
}
