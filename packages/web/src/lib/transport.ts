/**
 * 交通タブ: これから出発する便の抽出と、曜日からのダイヤ種別の推定。
 *
 * どの日にどのダイヤで走るかは、バス時刻表のデータが持つ公式の運行カレンダーで決める（`busScheduleOn`）。
 * ここの `estimateDayKind` は、公式カレンダーにその日が無い系統の代わりのダイヤを選ぶときと、
 * 公式カレンダーが曜日と食い違っていないかを確かめるときにだけ使う。
 */
import { readBusDeparture, splitISODate, weekdayOf, type BusDataset, type BusDayKind, type BusDeparture, type ISODate } from '@ariake/shared'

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

/**
 * 公式の運行カレンダーで、その日に休日（または土曜）のダイヤで走る方面が過半数なら、その種別。
 * 過半数でなければ null。その日が載っている方面だけを数える。
 */
export function officialDayOffKind(bus: BusDataset, date: ISODate): 'holiday' | 'saturday' | null {
  let listed = 0
  const votes = { holiday: 0, saturday: 0 }
  for (const stop of bus.stops) {
    for (const route of stop.routes) {
      for (const direction of route.directions) {
        const schedule = direction.schedules.find((entry) => entry.dates.includes(date))
        // 種別の無い特定日のダイヤは、どの曜日のダイヤとも言えないので数えない
        if (!schedule || schedule.kinds.length === 0) continue
        listed++
        if (schedule.kinds.includes('holiday')) votes.holiday++
        if (schedule.kinds.includes('saturday')) votes.saturday++
      }
    }
  }
  if (votes.holiday * 2 > listed) return 'holiday'
  if (votes.saturday * 2 > listed) return 'saturday'
  return null
}

/**
 * その日のダイヤ種別の推定。
 * 曜日・祝日・年末年始から決める（`getDayType`）。それが平日でも、公式の運行カレンダーで大半の方面が
 * 休日・土曜のダイヤで走る日（公式が年末を休日ダイヤにしている日など）は、公式に合わせる。
 * 逆（曜日では休日なのに公式が平日）は公式に合わせない: 公式カレンダーは、先の祝日を平日のまま載せていることがある。
 */
export function estimateDayKind(date: ISODate, holidays: Readonly<Record<ISODate, string>>, bus: BusDataset): BusDayKind {
  const byWeekday = getDayType(date, holidays)
  return byWeekday === 'weekday' ? (officialDayOffKind(bus, date) ?? 'weekday') : byWeekday
}

/** 現在時刻（"HH:MM"）以降に出発する便（データの便 "HH:MM" / "HH:MM 行き先" を読んで返す）。 */
export function upcomingDepartures(departures: readonly string[], currentTime: string): BusDeparture[] {
  const current = toMinutes(currentTime)
  return departures
    .map(readBusDeparture)
    .filter((departure): departure is BusDeparture => departure !== null && toMinutes(departure.time) >= current)
}
