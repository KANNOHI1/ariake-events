import type { Audience, CategoryId, EventStatus, FacilityId, ISODate, Period } from '@ariake/shared'
import type { FetchText } from '../http'

/** 公式サイトから読み取った1イベント。ID・来場者数・初出日時は後段で付ける。 */
export interface EventDraft {
  facility: FacilityId
  /** 公式サイト上の識別子（詳細ページの番号など）。施設内で一意。 */
  key: string
  title: string
  performers: string | null
  category: CategoryId
  status: EventStatus
  periods: Period[]
  times: Record<ISODate, string>
  timeNote: string | null
  venue: string | null
  audience: Audience | null
  description: string | null
  imageUrl: string | null
  url: string
  /** 施設見学など、集客イベントとして数えないもの */
  noCrowd?: boolean
}

export interface SourceContext {
  fetchText: FetchText
  /** 実行時点の日本の暦日 */
  today: ISODate
  log: (message: string) => void
}

export interface SourceResult {
  drafts: EventDraft[]
  /**
   * 取得結果そのものが信用できない問題（公式サイトの件数表示と合わない等）。
   * 1つでもあれば、この施設は今回「取得失敗」とし、前回のデータを残す。
   */
  problems: string[]
  /** 個別の項目を読み取れなかった等、結果は使うが人が確認すべき点。 */
  warnings: string[]
}

export interface Source {
  facility: FacilityId
  collect: (ctx: SourceContext) => Promise<SourceResult>
}

const BRACKETED = /[【\[（(]([^】\]）)]*)[】\]）)]/g
// 「公演中止」「開催延期」のように、公演そのものの中止・延期だけを拾う。
// 「一部公演中止」「延期分の振替公演」は、その公演自体は行われる（または一部だけ）ので対象にしない。
const CANCELLED = /^(?:全?公演|本公演|開催|イベント)?中止$/
const POSTPONED = /^(?:全?公演|本公演|開催|イベント)?延期$/
const LEADING_MARKER = /^\s*[【\[（(][^】\]）)]*[】\]）)]\s*/

/**
 * タイトル中の【公演中止】【公演延期】を状態として読む。
 * 先頭に付いている場合は、タイトルからその部分を外す（状態は別に表示するため）。
 */
export function splitStatus(rawTitle: string): { title: string; status: EventStatus } {
  let status: EventStatus = 'scheduled'
  for (const match of rawTitle.matchAll(BRACKETED)) {
    const marker = (match[1] ?? '').replace(/\s+/g, '')
    if (CANCELLED.test(marker)) {
      status = 'cancelled'
      break
    }
    if (POSTPONED.test(marker)) status = 'postponed'
  }
  if (status === 'scheduled') return { title: rawTitle, status }

  let title = rawTitle
  for (;;) {
    const leading = LEADING_MARKER.exec(title)
    const marker = leading?.[0].replace(/[\s【\[（(】\]）)]/g, '') ?? ''
    if (!leading || !(CANCELLED.test(marker) || POSTPONED.test(marker))) break
    title = title.slice(leading[0].length)
  }
  return { title: title.trim() || rawTitle, status }
}

/**
 * 公演名欄と出演者欄のように、複数の欄のどれに印が付いていても状態として読む。
 * どれか1つでも中止なら中止、そうでなく延期があれば延期。印は各欄から外す。
 */
export function splitStatusOf(...rawTexts: string[]): { texts: string[]; status: EventStatus } {
  const parts = rawTexts.map((text) => (text ? splitStatus(text) : { title: text, status: 'scheduled' as EventStatus }))
  const status: EventStatus = parts.some((part) => part.status === 'cancelled')
    ? 'cancelled'
    : parts.some((part) => part.status === 'postponed')
      ? 'postponed'
      : 'scheduled'
  return { texts: parts.map((part) => part.title), status }
}
