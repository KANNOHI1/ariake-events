'use client'

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  busScheduleOn,
  formatMonthDay,
  getFacility,
  splitISODate,
  tokyoDateOf,
  tokyoTimeOf,
  type BusDataset,
  type BusDayKind,
  type BusRoute,
  type ISODate,
} from '@ariake/shared'
import { ACCESS_CHECKED_ON, OPERATOR_SITES, VENUE_ACCESS, type VenueAccess } from '../data/access'
import { BUS_OFFICIAL_URL, busDataset } from '../data/busTimetable'
import { getDayType, isYearEndPeriod, upcomingDepartures } from '../lib/transport'
import { ExternalLinkIcon } from './icons'

const MODES = [
  { key: 'access', label: '会場への行き方' },
  { key: 'bus', label: 'バス時刻表' },
] as const

type Mode = (typeof MODES)[number]['key']

/** 1系統・1方面あたり、直近の何本を表示するか */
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
        {/* 読み上げでは「○○の公式の案内」。見えている文言（公式の案内）を、そのまま名前に含める */}
        <a
          href={venue.sourceUrl}
          {...EXTERNAL}
          className="inline-flex flex-none items-center gap-1 text-xs font-medium text-primary-700 underline-offset-2 hover:underline"
        >
          <span>
            <span className="sr-only">{`${facility.name}の`}</span>公式の案内
          </span>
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

function AccessPanel({ venues }: { venues: readonly VenueAccess[] }) {
  return (
    <section aria-labelledby="transport-access-heading" className="px-4 pb-2 pt-2">
      <h2 id="transport-access-heading" className="sr-only">
        会場への行き方
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {venues.map((venue) => (
          <VenueCard key={venue.facility} venue={venue} />
        ))}
      </div>

      <section aria-labelledby="operator-sites-heading" className="mt-6">
        <h3 id="operator-sites-heading" className="text-sm font-bold text-near-black">
          時刻表・運行情報
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          電車・BRT・バスの時刻と運行状況は、各社の公式サイトで確認してください。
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
    </section>
  )
}

interface RouteCardProps {
  route: BusRoute
  stopName: string
  today: ISODate
  /** 公式の運行カレンダーに今日が無いときに使う、曜日から推定したダイヤの種別 */
  dayKind: BusDayKind
  currentTime: string
}

function RouteCard({ route, stopName, today, dayKind, currentTime }: RouteCardProps) {
  const directions = route.directions.map((direction) => {
    const { schedule } = busScheduleOn(direction, today, dayKind)
    const upcoming = schedule ? upcomingDepartures(schedule.departures, currentTime) : []
    return {
      label: `${direction.destination}行`,
      runsToday: schedule !== null,
      shown: upcoming.slice(0, VISIBLE_DEPARTURES),
      // この方面で、表示しきれなかった便の数
      more: Math.max(0, upcoming.length - VISIBLE_DEPARTURES),
    }
  })
  const rows = Math.max(0, ...directions.map((direction) => direction.shown.length))
  const runsToday = directions.some((direction) => direction.runsToday)
  const divider = (index: number, tone: string) => (index > 0 ? `border-l ${tone}` : '')

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <header className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="text-sm font-bold text-near-black">{route.name}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{`${stopName} 発`}</p>
      </header>

      {rows === 0 ? (
        <p className="px-4 py-5 text-center text-sm text-slate-500">{runsToday ? '本日の運行は終了しました' : '本日の運行はありません'}</p>
      ) : (
        // 行き先（列の見出し）と時刻の対応が読み上げでも分かるよう、表として組む
        <table className="w-full table-fixed border-collapse text-center">
          <caption className="sr-only">{`${route.name} ${stopName} 発の、これから出る便`}</caption>
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50">
              {directions.map((direction, index) => (
                <th key={direction.label} scope="col" className={`px-3 py-2 text-xs font-medium text-slate-600 ${divider(index, 'border-slate-200')}`}>
                  {direction.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, row) => (
              <tr key={row} className={row % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                {directions.map((direction, index) => {
                  const departure = direction.shown[row]
                  return (
                    <td key={direction.label} className={`px-3 py-2 text-sm tabular-nums text-slate-800 ${divider(index, 'border-slate-100')}`}>
                      {departure ? (
                        <>
                          {departure.time}
                          {/* 途中止まりなど、この列の行き先まで行かない便は、行き先を添える */}
                          {departure.destination ? <span className="block text-xs leading-tight text-slate-500">{`${departure.destination}行`}</span> : null}
                        </>
                      ) : row === 0 ? (
                        // 片方の方面だけ便が無いときは、空欄にせず理由を書く
                        <span className="text-xs text-slate-500">{direction.runsToday ? '運行終了' : '本日は運行なし'}</span>
                      ) : null}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          {directions.some((direction) => direction.more > 0) ? (
            <tfoot>
              <tr className="border-t border-slate-100">
                {directions.map((direction, index) => (
                  <td key={direction.label} className={`px-3 py-2 text-xs text-slate-500 ${divider(index, 'border-slate-100')}`}>
                    {direction.more > 0 ? `ほか ${direction.more} 本` : null}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      )}
    </article>
  )
}

function BusPanel({ now, holidays, bus }: { now: Date; holidays: Readonly<Record<ISODate, string>>; bus: BusDataset }) {
  const stops = bus.stops
  const baseId = useId()
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [stopName, setStopName] = useState(stops[0]?.name ?? '')
  const selected = Math.max(0, stops.findIndex((entry) => entry.name === stopName))
  const stop = stops[selected]

  // 端末のタイムゾーンに関係なく、日本時間で判定する
  const today = tokyoDateOf(now)
  const currentTime = tokyoTimeOf(now)
  const dayKind = getDayType(today, holidays)
  // 公式の運行カレンダーに今日が載っていない方面は、曜日から推定したダイヤを出している（その曜日に走らない系統は除く）
  const estimated = (stop?.routes ?? []).some((route) =>
    route.directions.some((direction) => {
      const choice = busScheduleOn(direction, today, dayKind)
      return choice.schedule !== null && !choice.certain
    })
  )

  // タブの作法: 左右の矢印キー・Home・End で、選択とフォーカスを一緒に動かす
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = stops.length - 1
    const targets: Record<string, number> = {
      ArrowRight: selected === last ? 0 : selected + 1,
      ArrowLeft: selected === 0 ? last : selected - 1,
      Home: 0,
      End: last,
    }
    const next = targets[event.key]
    const target = next === undefined ? undefined : stops[next]
    if (next === undefined || !target) return
    event.preventDefault()
    setStopName(target.name)
    tabRefs.current[next]?.focus()
  }

  const officialLink = (
    <a href={BUS_OFFICIAL_URL} {...EXTERNAL} className="font-medium text-primary-700 underline underline-offset-2">
      都バスの公式サイト
    </a>
  )
  const caution = 'mx-4 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm leading-relaxed text-amber-950'

  return (
    <section aria-labelledby="transport-bus-heading">
      <h2 id="transport-bus-heading" className="sr-only">
        バス時刻表
      </h2>
      {isYearEndPeriod(today) ? (
        <p role="note" className={caution}>
          年末年始は特別なダイヤで運行することがあります。下の時刻と異なる場合があるので、{officialLink}で確認してください。
        </p>
      ) : null}
      {estimated ? (
        <p role="note" className={caution}>
          公式の運行カレンダーに今日の分が無い系統があり、曜日から推定したダイヤを表示しています。{officialLink}で確認してください。
        </p>
      ) : null}
      <p className="px-4 pb-2 text-xs text-slate-500">{`${formatMonthDay(today)} ${currentTime} 現在`}</p>
      <div className="flex overflow-x-auto border-b border-slate-200 px-4" role="tablist" aria-label="停留所">
        {stops.map((entry, index) => (
          <button
            key={entry.name}
            ref={(element) => {
              tabRefs.current[index] = element
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${index}`}
            aria-selected={index === selected}
            aria-controls={`${baseId}-panel`}
            tabIndex={index === selected ? 0 : -1}
            onClick={() => setStopName(entry.name)}
            onKeyDown={onTabKeyDown}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
              index === selected ? 'border-primary-500 text-primary-700' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {entry.name}
          </button>
        ))}
      </div>

      {stop ? (
        <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${selected}`} className="grid gap-4 px-4 py-4 lg:grid-cols-2">
          {stop.routes.map((route) => (
            <RouteCard key={route.name} route={route} stopName={stop.name} today={today} dayKind={dayKind} currentTime={currentTime} />
          ))}
        </div>
      ) : null}

      <p className="px-4 pb-2 text-xs leading-relaxed text-slate-500">
        {`都バスの公式オープンデータ（${dateLabel(tokyoDateOf(new Date(bus.sourceUpdatedAt)))}更新分）から自動で作成しています。遅延・運休・臨時ダイヤは反映されません。最新の運行状況は`}
        {officialLink}
        で確認してください。
      </p>
      <p className="px-4 pb-2 text-xs leading-relaxed text-slate-500">
        出典: 東京都交通局・公共交通オープンデータ協議会（クリエイティブ・コモンズ 表示 4.0 国際）。公開データを加工して作成。
      </p>
    </section>
  )
}

interface Props {
  now: Date
  holidays: Readonly<Record<ISODate, string>>
  /** 会場への行き方のデータ（既定は `data/access.ts`。テストで差し替える） */
  venues?: readonly VenueAccess[]
  /** バス時刻表のデータ（既定は公式データから作った `data/bus.json`。テストで差し替える） */
  bus?: BusDataset
}

/**
 * 交通タブ。会場ごとの最寄り駅・停留所と、近くのバス停の時刻表（都バスの公式オープンデータ）。
 * 電車と BRT の時刻表は持たず、各社の公式サイトに案内する。
 */
export default function TransportView({ now, holidays, venues = VENUE_ACCESS, bus = busDataset }: Props) {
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

      {mode === 'access' ? <AccessPanel venues={venues} /> : <BusPanel now={now} holidays={holidays} bus={bus} />}
    </div>
  )
}
