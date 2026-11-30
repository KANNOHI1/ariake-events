/**
 * 日付ユーティリティ。
 *
 * このプロジェクトの日付はすべて「日本時間の暦日」を表す "YYYY-MM-DD" 文字列で扱う。
 * Date オブジェクトのローカルタイムゾーンには一切依存しない（CI は UTC、利用者の端末は JST）。
 * 暦日の計算は UTC の 0 時を借りて行う。日本には夏時間がないので、JST は常に UTC+9。
 */

export type ISODate = string

const DAY_MS = 86_400_000
const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** 年月日から "YYYY-MM-DD" を作る。存在しない日付なら null。 */
export function makeISODate(year: number, month: number, day: number): ISODate | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
  return `${year}-${pad2(month)}-${pad2(day)}`
}

/** 実在する暦日を表す "YYYY-MM-DD" かどうか。 */
export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== 'string') return false
  const m = ISO_DATE_RE.exec(value)
  if (!m) return false
  return makeISODate(Number(m[1]), Number(m[2]), Number(m[3])) === value
}

export function splitISODate(date: ISODate): { year: number; month: number; day: number } {
  const m = ISO_DATE_RE.exec(date)
  if (!m) throw new Error(`Invalid ISO date: ${date}`)
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
}

function toEpochDay(date: ISODate): number {
  const { year, month, day } = splitISODate(date)
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS)
}

function fromEpochDay(epochDay: number): ISODate {
  return new Date(epochDay * DAY_MS).toISOString().slice(0, 10)
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromEpochDay(toEpochDay(date) + days)
}

/** to - from の日数。同じ日なら 0。 */
export function diffDays(from: ISODate, to: ISODate): number {
  return toEpochDay(to) - toEpochDay(from)
}

/** 0=日曜 … 6=土曜 */
export function weekdayOf(date: ISODate): number {
  const { year, month, day } = splitISODate(date)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** start から end まで（両端含む）の暦日を列挙する。 */
export function eachDay(start: ISODate, end: ISODate): ISODate[] {
  const from = toEpochDay(start)
  const to = toEpochDay(end)
  const out: ISODate[] = []
  for (let d = from; d <= to; d++) out.push(fromEpochDay(d))
  return out
}

/** ある瞬間の、日本時間での暦日。 */
export function tokyoDateOf(instant: Date): ISODate {
  return new Date(instant.getTime() + TOKYO_OFFSET_MS).toISOString().slice(0, 10)
}

/** ある瞬間の、日本時間での時刻 "HH:MM"。 */
export function tokyoTimeOf(instant: Date): string {
  return new Date(instant.getTime() + TOKYO_OFFSET_MS).toISOString().slice(11, 16)
}

/** 月を n か月ずらす。month は 1〜12。 */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12 + 12) % 12 + 1 }
}

export function monthRange(year: number, month: number): { start: ISODate; end: ISODate } {
  return {
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(daysInMonth(year, month))}`,
  }
}

// ---- 表示用 -------------------------------------------------------------

export const WEEKDAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'] as const

/** "11月29日(日)" */
export function formatMonthDay(date: ISODate): string {
  const { month, day } = splitISODate(date)
  return `${month}月${day}日(${WEEKDAY_LABELS[weekdayOf(date)]})`
}

/** "2026年11月29日(日)" */
export function formatFullDate(date: ISODate): string {
  const { year } = splitISODate(date)
  return `${year}年${formatMonthDay(date)}`
}

/** "11/29(日)" */
export function formatShortDate(date: ISODate): string {
  const { month, day } = splitISODate(date)
  return `${month}/${day}(${WEEKDAY_LABELS[weekdayOf(date)]})`
}

/**
 * 期間を "11/28(土)〜11/30(月)" の形にする。1日だけなら "11/29(日)"。
 * baseYear と違う年が絡むときだけ年を付ける（"2027/1/9(土)"）。
 */
export function formatRange(start: ISODate, end: ISODate, baseYear?: number): string {
  const one = (date: ISODate): string => {
    const { year } = splitISODate(date)
    const short = formatShortDate(date)
    return baseYear !== undefined && year !== baseYear ? `${year}/${short}` : short
  }
  return start === end ? one(start) : `${one(start)}〜${one(end)}`
}
