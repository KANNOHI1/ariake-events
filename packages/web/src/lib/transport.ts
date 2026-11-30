/**
 * 交通タブ: これから出発する便の抽出と、曜日からのダイヤ種別の推定。
 *
 * どの日にどのダイヤで走るかは、バス時刻表のデータが持つ公式の運行カレンダーで決める（`busScheduleOn`）。
 * ここの `getDayType` は、公式カレンダーにその日が無いときの代わりにだけ使う。
 */
import { readBusDeparture, splitISODate, weekdayOf, type BusDayKind, type BusDeparture, type ISODate } from '@ariake/shared'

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

/** 12/30〜1/3 は、曜日にかかわらず休日ダイヤと推定する。 */
function usesHolidayScheduleAtYearEnd(date: ISODate): boolean {
  const { month, day } = splitISODate(date)
  return (month === 12 && day >= 30) || (month === 1 && day <= 3)
}

/**
 * 曜日から推定した、その日のダイヤ種別。
 * 日曜・祝日・年末年始（12/30〜1/3）は休日ダイヤ、土曜は土曜ダイヤ、それ以外は平日ダイヤ。
 */
export function getDayType(date: ISODate, holidays: Readonly<Record<ISODate, string>> = {}): BusDayKind {
  const weekday = weekdayOf(date)
  if (weekday === 0 || date in holidays || usesHolidayScheduleAtYearEnd(date)) return 'holiday'
  if (weekday === 6) return 'saturday'
  return 'weekday'
}

/** 現在時刻（"HH:MM"）以降に出発する便（データの便 "HH:MM" / "HH:MM 行き先" を読んで返す）。 */
export function upcomingDepartures(departures: readonly string[], currentTime: string): BusDeparture[] {
  const current = toMinutes(currentTime)
  return departures
    .map(readBusDeparture)
    .filter((departure): departure is BusDeparture => departure !== null && toMinutes(departure.time) >= current)
}
