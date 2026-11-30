'use client'

import { useState } from 'react'
import {
  getCategoryLabel,
  getFacility,
  splitISODate,
  timeTextOn,
  totalDaysOf,
  type Audience,
  type EventRecord,
  type ISODate,
} from '@ariake/shared'
import { facilityPhotoOf } from '../lib/facilityPhoto'
import { agendaTimeLines, dayIndexOf, formatPeriods, formatPeriodsCompact } from '../lib/format'
import { CATEGORY_BADGE, FACILITY_BADGE } from '../lib/theme'
import { canSearchTickets } from '../lib/ticketSearch'
import { CalendarIcon, ClockIcon, MapPinIcon, TicketIcon } from './icons'
import TicketDialog from './TicketDialog'

export type CardLayout = 'list' | 'grid'

interface Props {
  event: EventRecord
  today: ISODate
  /** どの日の欄に出しているか。その日の時刻表記を選ぶのに使う。 */
  date: ISODate
  /** day: 1日分の一覧（「2日目」を添える） / agenda: 月の予定表（開催期間を曜日つきで出す） */
  context?: 'day' | 'agenda'
  layout?: CardLayout
  /** 幅の狭い場所（カレンダー横のパネルなど）に置くとき。ボタンをアイコンだけにする。 */
  compact?: boolean
}

// 会場名より先に出す（幅が足りず会場名が省略されても、入場区分は読めるように）
const AUDIENCE_LABELS: Record<Audience, string> = {
  general: '一般公開',
  business: '商談',
  mixed: '商談・一般公開',
  closed: '関係者のみ',
}

const STATUS_LABELS = { cancelled: '中止', postponed: '延期' } as const

const BADGE = 'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold leading-4'

export default function EventCard({ event, today, date, context = 'day', layout = 'list', compact = false }: Props) {
  const [imageFailed, setImageFailed] = useState(false)
  const [ticketOpen, setTicketOpen] = useState(false)

  const facility = getFacility(event.facility)
  const fallbackPhoto = facilityPhotoOf(event.facility)
  const usesFacilityPhoto = !event.imageUrl || imageFailed
  const imageSrc = usesFacilityPhoto ? fallbackPhoto : (event.imageUrl as string)

  const inactive = event.status !== 'scheduled'
  const multiDay = totalDaysOf(event) > 1
  // 日ビューではその日の時刻。予定表では期間全体を載せるので、日によって違えば日付つきで並べる
  const dayTime = timeTextOn(event, date)
  const timeLines = context === 'agenda' ? agendaTimeLines(event) : dayTime ? [dayTime] : []
  const baseYear = splitISODate(date).year
  // 1日だけの開催は、見出しの日付と同じなので繰り返さない
  let periodText: string | null = null
  if (multiDay) {
    if (context === 'agenda') {
      periodText = formatPeriods(event, baseYear)
    } else {
      const dayIndex = dayIndexOf(event, date)
      periodText = formatPeriodsCompact(event, baseYear) + (dayIndex ? `・${dayIndex}日目` : '')
    }
  }
  const venueText = [event.audience ? AUDIENCE_LABELS[event.audience] : null, event.venue === 'MAIN ARENA' ? null : event.venue]
    .filter(Boolean)
    .join('・')
  // 出演者欄が公演名の言い換えに過ぎないとき（"GLAY" と "GLAY ARENA TOUR…"）は繰り返さない
  const performers = event.performers && !event.title.includes(event.performers) ? event.performers : null
  const subline = performers ?? event.description
  const showTicket = canSearchTickets(event, today)

  const isList = layout === 'list'

  return (
    <article
      className={`relative overflow-hidden rounded-2xl bg-white shadow-card transition-shadow hover:shadow-card-hover ${
        isList ? 'flex min-h-[10.25rem]' : 'flex flex-col'
      } ${inactive ? 'opacity-70' : ''}`}
    >
      <div className={`relative shrink-0 overflow-hidden bg-slate-900 ${isList ? 'w-[38%]' : 'aspect-video w-full'}`}>
        {usesFacilityPhoto ? null : (
          <img
            src={imageSrc}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full scale-150 object-cover opacity-60 blur-md"
          />
        )}
        <img
          src={imageSrc}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className={`absolute inset-0 h-full w-full ${usesFacilityPhoto ? 'object-cover' : 'object-contain'} ${inactive ? 'grayscale' : ''}`}
        />
        {inactive ? (
          <span className="absolute left-2 top-2 rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-bold text-white">
            {STATUS_LABELS[event.status as keyof typeof STATUS_LABELS]}
          </span>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <div className="flex flex-wrap gap-1">
          <span className={`${BADGE} ${FACILITY_BADGE[event.facility]}`} title={facility.name}>
            {facility.shortName}
          </span>
          <span className={`${BADGE} ${CATEGORY_BADGE[event.category]}`}>{getCategoryLabel(event.category)}</span>
        </div>

        <h3 className={`line-clamp-2 text-sm font-bold leading-snug text-near-black ${inactive ? 'line-through decoration-slate-400' : ''}`}>
          <a
            href={event.url}
            target="_blank"
            rel="noopener noreferrer"
            className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary-500"
          >
            {event.title}
          </a>
        </h3>

        {subline ? <p className="truncate text-xs text-slate-500">{subline}</p> : null}

        <div className={`flex items-end justify-between gap-2 ${isList ? 'mt-auto' : 'mt-1'}`}>
          <div className="min-w-0 space-y-0.5 text-xs text-slate-600">
            {timeLines.length > 0 ? (
              <div className="flex items-start gap-1">
                <ClockIcon size={13} className="mt-[1.5px] shrink-0 text-slate-400" />
                <div className="min-w-0">
                  {timeLines.map((line) => (
                    <p key={line} className="line-clamp-3">
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
            {periodText ? (
              <p className="flex items-center gap-1">
                <CalendarIcon size={13} className="shrink-0 text-slate-400" />
                <span className="truncate">{periodText}</span>
              </p>
            ) : null}
            {venueText ? (
              <p className="flex items-center gap-1">
                <MapPinIcon size={13} className="shrink-0 text-slate-400" />
                <span className="truncate">{venueText}</span>
              </p>
            ) : null}
          </div>

          {showTicket ? (
            <button
              type="button"
              onClick={() => setTicketOpen(true)}
              aria-label={`「${event.title}」のチケットを探す`}
              className="relative z-10 flex h-8 shrink-0 items-center gap-1 rounded-full border border-primary-100 bg-primary-50 px-2 text-[11px] font-bold text-primary-700 transition-colors hover:bg-primary-100 sm:px-2.5"
            >
              <TicketIcon size={16} />
              {compact ? null : <span className="hidden sm:inline">チケット</span>}
            </button>
          ) : null}
        </div>
      </div>

      {showTicket ? <TicketDialog event={event} open={ticketOpen} onClose={() => setTicketOpen(false)} /> : null}
    </article>
  )
}
