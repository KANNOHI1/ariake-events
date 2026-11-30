/** イベントと日付の関係を扱う純粋関数。 */
import { addDays, diffDays, type ISODate } from './date'
import type { EventRecord, Period } from './schema'

/** 期間を昇順に並べ、重なり・隣接をまとめる。 */
export function normalizePeriods(periods: readonly Period[]): Period[] {
  const sorted = [...periods]
    .filter((p) => p.start <= p.end)
    .sort((a, b) => (a.start === b.start ? a.end.localeCompare(b.end) : a.start.localeCompare(b.start)))
  const merged: Period[] = []
  for (const p of sorted) {
    const last = merged[merged.length - 1]
    if (last && p.start <= addDays(last.end, 1)) {
      if (p.end > last.end) last.end = p.end
    } else {
      merged.push({ start: p.start, end: p.end })
    }
  }
  return merged
}

/** 日付の集合を、連続する日をまとめた期間の配列にする。 */
export function datesToPeriods(dates: Iterable<ISODate>): Period[] {
  return normalizePeriods([...new Set(dates)].map((d) => ({ start: d, end: d })))
}

export function firstDateOf(event: Pick<EventRecord, 'periods'>): ISODate {
  const first = event.periods[0]
  if (!first) throw new Error('event has no periods')
  return first.start
}

export function lastDateOf(event: Pick<EventRecord, 'periods'>): ISODate {
  const last = event.periods[event.periods.length - 1]
  if (!last) throw new Error('event has no periods')
  return last.end
}

/** その日が開催日に含まれるか。 */
export function coversDate(event: Pick<EventRecord, 'periods'>, date: ISODate): boolean {
  return event.periods.some((p) => p.start <= date && date <= p.end)
}

/** 開催日が [start, end] と1日でも重なるか。 */
export function overlapsRange(event: Pick<EventRecord, 'periods'>, start: ISODate, end: ISODate): boolean {
  return event.periods.some((p) => p.start <= end && p.end >= start)
}

/** 開催日数の合計（飛び石開催は開催日のみ数える）。 */
export function totalDaysOf(event: Pick<EventRecord, 'periods'>): number {
  return event.periods.reduce((sum, p) => sum + diffDays(p.start, p.end) + 1, 0)
}

/** date 以降で最初の開催日。もう無ければ null。 */
export function nextDateOnOrAfter(event: Pick<EventRecord, 'periods'>, date: ISODate): ISODate | null {
  for (const p of event.periods) {
    if (p.end < date) continue
    return p.start > date ? p.start : date
  }
  return null
}

/** その日に表示する時刻表記。日付別があればそれを、無ければ全日共通の表記を返す。 */
export function timeTextOn(event: Pick<EventRecord, 'times' | 'timeNote'>, date: ISODate): string | null {
  return event.times[date] ?? event.timeNote
}
