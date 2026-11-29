import {
  formatRange,
  tokyoDateOf,
  tokyoTimeOf,
  splitISODate,
  totalDaysOf,
  diffDays,
  coversDate,
  type EventRecord,
  type ISODate,
} from '@ariake/shared'

/** 7,200 → "約7,200人"、62,900 → "約6.3万人" */
export function formatVisitors(count: number): string {
  if (count >= 10_000) {
    const man = Math.round(count / 1_000) / 10
    return `約${Number.isInteger(man) ? man.toFixed(0) : man.toFixed(1)}万人`
  }
  return `約${count.toLocaleString('ja-JP')}人`
}

/** ISO 日時 → 日本時間の "11/29 20:56" */
export function formatTimestamp(iso: string): string {
  const instant = new Date(iso)
  const { month, day } = splitISODate(tokyoDateOf(instant))
  return `${month}/${day} ${tokyoTimeOf(instant)}`
}

/** 開催期間の表記。飛び石開催は「、」でつなぐ。 */
export function formatPeriods(event: Pick<EventRecord, 'periods'>, baseYear: number): string {
  return event.periods.map((period) => formatRange(period.start, period.end, baseYear)).join('、')
}

/** 開催期間の短い表記（曜日なし）。"11/28〜11/30"。カードの狭い欄で使う。 */
export function formatPeriodsCompact(event: Pick<EventRecord, 'periods'>, baseYear: number): string {
  const one = (date: ISODate): string => {
    const { year, month, day } = splitISODate(date)
    return year === baseYear ? `${month}/${day}` : `${year}/${month}/${day}`
  }
  return event.periods.map((period) => (period.start === period.end ? one(period.start) : `${one(period.start)}〜${one(period.end)}`)).join('、')
}

/**
 * 複数日開催のイベントが、その日で何日目かを返す（飛び石開催は開催日だけを数える）。
 * 1日だけの開催・1か月を超える長期開催・開催日でない日は null。
 */
export function dayIndexOf(event: Pick<EventRecord, 'periods'>, date: ISODate): number | null {
  const total = totalDaysOf(event)
  if (total < 2 || total > 31 || !coversDate(event, date)) return null
  let index = 0
  for (const period of event.periods) {
    if (date > period.end) {
      index += diffDays(period.start, period.end) + 1
    } else {
      index += diffDays(period.start, date) + 1
      break
    }
  }
  return index
}
