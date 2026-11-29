/** 日本の祝日（振替休日を含む）。カレンダー表示と、交通タブの休日ダイヤ判定に使う。 */
import Holidays from 'date-holidays'
import { splitISODate, type ISODate } from '@ariake/shared'

const jp = new Holidays('JP')

/** [start, end] に含まれる祝日を「日付 → 名称」で返す。 */
export function holidaysBetween(start: ISODate, end: ISODate): Record<ISODate, string> {
  const result: Record<ISODate, string> = {}
  for (let year = splitISODate(start).year; year <= splitISODate(end).year; year++) {
    for (const holiday of jp.getHolidays(year)) {
      if (holiday.type !== 'public') continue
      // date は "2026-11-23 00:00:00" 形式（現地日付）
      const date = holiday.date.slice(0, 10)
      if (date >= start && date <= end) result[date] = holiday.name
    }
  }
  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)))
}
