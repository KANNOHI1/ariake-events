/** 交通タブ: ダイヤの種別判定と、これから出発する便の抽出。 */
import { splitISODate, weekdayOf, type ISODate } from '@ariake/shared'
import type { DirectionSchedule } from '../data/busTimetable'

export type DayType = 'weekday' | 'saturday' | 'holiday'

export const DAY_TYPE_LABELS: Record<DayType, string> = {
  weekday: '平日ダイヤ',
  saturday: '土曜ダイヤ',
  holiday: '休日ダイヤ',
}

export function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return hours * 60 + minutes
}

/**
 * 年末年始（12/29〜1/3）か。
 * この期間のバスは特別なダイヤで運行し、対象日や内容は年によって変わる。
 * 手元の時刻表では正しさを保証できないので、画面に注意書きを出す。
 */
export function isYearEndPeriod(date: ISODate): boolean {
  const { month, day } = splitISODate(date)
  return (month === 12 && day >= 29) || (month === 1 && day <= 3)
}

/** 12/30〜1/3 は、曜日にかかわらず休日ダイヤとして扱う。 */
function usesHolidayScheduleAtYearEnd(date: ISODate): boolean {
  const { month, day } = splitISODate(date)
  return (month === 12 && day >= 30) || (month === 1 && day <= 3)
}

/**
 * その日のダイヤ種別。
 * 日曜・祝日・年末年始（12/30〜1/3）は休日ダイヤ、土曜は土曜ダイヤ、それ以外は平日ダイヤ。
 */
export function getDayType(date: ISODate, holidays: Readonly<Record<ISODate, string>> = {}): DayType {
  const weekday = weekdayOf(date)
  if (weekday === 0 || date in holidays || usesHolidayScheduleAtYearEnd(date)) return 'holiday'
  if (weekday === 6) return 'saturday'
  return 'weekday'
}

/** その日のダイヤ種別に合う時刻表。 */
export function getSchedule(direction: DirectionSchedule, dayType: DayType): string[] {
  return direction[dayType]
}

/** 現在時刻（"HH:MM"）以降に出発する便。 */
export function filterUpcoming(departures: readonly string[], currentTime: string): string[] {
  const current = toMinutes(currentTime)
  return departures.filter((time) => toMinutes(time) >= current)
}
