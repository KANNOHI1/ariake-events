import { FACILITIES, type DayStat } from '@ariake/shared'
import { formatVisitors } from '../lib/format'
import { FACILITY_DOT, LEVEL_STYLE } from '../lib/theme'
import CongestionBadge from './CongestionBadge'
import { UsersIcon } from './icons'

interface Props {
  /** その日の混雑度。来場見込みが無い日は undefined。 */
  stat: DayStat | undefined
}

/** その日の有明エリア全体の混雑予想（施設別の内訳つき）。 */
export default function DaySummary({ stat }: Props) {
  const level = stat?.level ?? 0
  const breakdown = FACILITIES.flatMap((facility) => {
    const visitors = stat?.byFacility[facility.id]
    return visitors ? [{ facility, visitors }] : []
  }).sort((a, b) => b.visitors - a.visitors)

  return (
    <section aria-label="この日の混雑予想" className={`rounded-2xl px-3 py-3 sm:px-4 ${LEVEL_STYLE[level].soft}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs font-bold text-slate-600">混雑予想</span>
        <CongestionBadge level={level} />
        {stat ? (
          <span className="flex items-center gap-1 text-sm text-slate-700">
            <UsersIcon size={16} className="text-slate-500" />
            想定来場 <strong className="font-bold text-near-black">{formatVisitors(stat.visitors)}</strong>
          </span>
        ) : (
          <span className="text-sm text-slate-600">大きなイベントの予定はありません</span>
        )}
      </div>

      {breakdown.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1">
          {breakdown.map(({ facility, visitors }) => (
            <li key={facility.id} className="flex items-center gap-1 rounded-full bg-white/80 px-2 py-1 text-[11px] text-slate-700">
              <span className={`h-2 w-2 shrink-0 rounded-full ${FACILITY_DOT[facility.id]}`} aria-hidden="true" />
              {facility.shortName}
              <span className="font-bold text-near-black">{formatVisitors(visitors).replace(/^約/, '')}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
