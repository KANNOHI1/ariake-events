'use client'

import { useState } from 'react'
import { getFacility, splitISODate, tokyoDateOf, tokyoTimeOf, type ISODate } from '@ariake/shared'
import { ACCESS_CHECKED_ON, OPERATOR_SITES, VENUE_ACCESS, type VenueAccess } from '../data/access'
import { BUS_OFFICIAL_URL, BUS_TIMETABLE_REVISED_ON, busStops, type BusRoute } from '../data/busTimetable'
import { DAY_TYPE_LABELS, filterUpcoming, getDayType, getSchedule, isYearEndPeriod, type DayType } from '../lib/transport'
import { ExternalLinkIcon } from './icons'

const MODES = [
  { key: 'access', label: '会場への行き方' },
  { key: 'bus', label: 'バス時刻表' },
] as const

type Mode = (typeof MODES)[number]['key']

/** 1系統あたり、直近の何本を表示するか */
const VISIBLE_DEPARTURES = 6

const EXTERNAL = { target: '_blank', rel: 'noopener noreferrer' } as const

/** "2026年4月1日" */
function dateLabel(date: ISODate): string {
  const { year, month, day } = splitISODate(date)
  return `${year}年${month}月${day}日`
}

function VenueCard({ venue }: { venue: VenueAccess }) {
  const facility = getFacility(venue.facility)
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="min-w-0 text-sm font-bold text-near-black">{facility.name}</h3>
        <a
          href={venue.sourceUrl}
          {...EXTERNAL}
          aria-label={`${facility.name}の公式アクセス案内`}
          className="inline-flex flex-none items-center gap-1 text-xs font-medium text-primary-700 underline-offset-2 hover:underline"
        >
          公式の案内
          <ExternalLinkIcon size={13} />
        </a>
      </header>

      <dl className="divide-y divide-slate-100">
        {venue.lines.map((line) => (
          <div key={line.line} className="flex gap-3 px-4 py-2.5">
            <dt className="w-[5.25rem] flex-none pt-0.5 text-xs font-bold text-slate-600">{line.line}</dt>
            <dd className="min-w-0 flex-1">
              <ul className="space-y-1">
                {line.stops.map((stop) => (
                  <li key={stop.name} className="flex flex-wrap items-baseline gap-x-2 text-sm text-slate-800">
                    <span>{stop.name}</span>
                    {stop.walk ? <span className="font-bold text-near-black">{stop.walk}</span> : null}
                    {stop.detail ? <span className="text-xs text-slate-500">{stop.detail}</span> : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>

      {venue.notes ? (
        <ul className="space-y-1 border-t border-amber-100 bg-amber-50 px-4 py-2.5 text-xs leading-relaxed text-amber-950">
          {venue.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </article>
  )
}

function AccessPanel() {
  return (
    <div className="px-4 pb-2 pt-2">
      <div className="grid gap-4 lg:grid-cols-2">
        {VENUE_ACCESS.map((venue) => (
          <VenueCard key={venue.facility} venue={venue} />
        ))}
      </div>

      <section aria-labelledby="operator-sites-heading" className="mt-6">
        <h2 id="operator-sites-heading" className="text-sm font-bold text-near-black">
          時刻表・運行情報
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          電車と BRT の時刻・運行状況は、各社の公式サイトで確認してください。
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {OPERATOR_SITES.map((site) => (
            <li key={site.name}>
              <a
                href={site.url}
                {...EXTERNAL}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                {site.name}
                <ExternalLinkIcon size={14} className="text-slate-400" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-5 text-xs leading-relaxed text-slate-500">
        {`駅・停留所と徒歩分数は、各会場の公式アクセス案内に書かれている内容です（${dateLabel(ACCESS_CHECKED_ON)}確認）。`}
      </p>
    </div>
  )
}

function RouteCard({ route, stopName, dayType, currentTime }: { route: BusRoute; stopName: string; dayType: DayType; currentTime: string }) {
  const directions = route.directions.map((direction) => ({
    label: direction.label,
    upcoming: filterUpcoming(getSchedule(direction, dayType), currentTime),
  }))
  const remaining = Math.max(0, ...directions.map((direction) => direction.upcoming.length))
  const rows = Math.min(remaining, VISIBLE_DEPARTURES)
  const columns = { gridTemplateColumns: `repeat(${directions.length}, minmax(0, 1fr))` }

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <header className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="text-sm font-bold text-near-black">{route.name}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{`${stopName} 発`}</p>
      </header>

      {remaining === 0 ? (
        <p className="px-4 py-5 text-center text-sm text-slate-500">本日の運行は終了しました</p>
      ) : (
        <div>
          <div className="grid border-b border-slate-100 bg-slate-50" style={columns}>
            {directions.map((direction, index) => (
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
              {directions.map((direction, index) => (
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
    </article>
  )
}

function BusPanel({ now, holidays }: Props) {
  const [stopName, setStopName] = useState(busStops[0]?.name ?? '')
  const stop = busStops.find((entry) => entry.name === stopName) ?? busStops[0]

  // 端末のタイムゾーンに関係なく、日本時間で判定する
  const today = tokyoDateOf(now)
  const currentTime = tokyoTimeOf(now)
  const dayType = getDayType(today, holidays)

  const officialLink = (
    <a href={BUS_OFFICIAL_URL} {...EXTERNAL} className="font-medium text-primary-700 underline underline-offset-2">
      都バスの公式サイト
    </a>
  )

  return (
    <>
      {isYearEndPeriod(today) ? (
        <p role="note" className="mx-4 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm leading-relaxed text-amber-950">
          年末年始は特別なダイヤで運行します。下の時刻と異なることがあるので、{officialLink}で確認してください。
        </p>
      ) : null}
      <p className="px-4 pb-2 text-xs text-slate-500">{`${currentTime} 現在・${DAY_TYPE_LABELS[dayType]}`}</p>
      <div className="flex overflow-x-auto border-b border-slate-200 px-4" role="tablist" aria-label="停留所">
        {busStops.map((entry) => (
          <button
            key={entry.name}
            type="button"
            role="tab"
            aria-selected={entry.name === stop?.name}
            onClick={() => setStopName(entry.name)}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
              entry.name === stop?.name ? 'border-primary-500 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {entry.name}
          </button>
        ))}
      </div>

      {stop ? (
        <>
          <div className="grid gap-4 px-4 py-4 lg:grid-cols-2">
            {stop.routes.map((route) => (
              <RouteCard key={route.name} route={route} stopName={stop.name} dayType={dayType} currentTime={currentTime} />
            ))}
          </div>
          {stop.otherRoutes ? (
            <p className="px-4 pb-3 text-sm leading-relaxed text-slate-700">
              {`この停留所には ${stop.otherRoutes.join('・')} も停まります。時刻は`}
              {officialLink}
              で確認してください。
            </p>
          ) : null}
        </>
      ) : null}

      <p className="px-4 pb-2 text-xs leading-relaxed text-slate-500">
        {`都バスの${dateLabel(BUS_TIMETABLE_REVISED_ON)}改正のダイヤです。その後の改正・臨時ダイヤ・遅延は反映していません。最新の時刻は`}
        {officialLink}
        で確認してください。
      </p>
    </>
  )
}

interface Props {
  now: Date
  holidays: Readonly<Record<ISODate, string>>
}

/**
 * 交通タブ。会場ごとの最寄り駅・停留所と、近くのバス停の時刻表。
 * 電車と BRT の時刻表は持たず、各社の公式サイトに案内する。
 */
export default function TransportView({ now, holidays }: Props) {
  const [mode, setMode] = useState<Mode>('access')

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

      {mode === 'access' ? <AccessPanel /> : <BusPanel now={now} holidays={holidays} />}
    </div>
  )
}
