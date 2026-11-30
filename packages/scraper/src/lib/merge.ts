/**
 * 今回の取得結果を、前回までのデータと突き合わせる。
 *
 * 公式サイトは「開催が始まった公演を一覧から外す」ことがある。取得結果で丸ごと上書きすると
 * 当日・開催中のイベントが消えるので、消えた理由を開催日から判断して残す／外すを決める。
 */
import {
  addDays,
  findEventIssues,
  firstDateOf,
  lastDateOf,
  type EventRecord,
  type FacilityId,
  type ISODate,
} from '@ariake/shared'
import { estimateVisitors } from './congestion'
import type { EventDraft } from '../sources/types'

/** 終了したイベントを何日間残すか（カレンダーで先月分を振り返れるように） */
export const RETENTION_DAYS = 31

export const eventIdOf = (facility: FacilityId, key: string): string => `${facility}-${key}`

export function toRecord(draft: EventDraft, previous: EventRecord | undefined, now: string): EventRecord {
  return {
    id: eventIdOf(draft.facility, draft.key),
    facility: draft.facility,
    title: draft.title,
    performers: draft.performers,
    category: draft.category,
    status: draft.status,
    periods: draft.periods,
    times: draft.times,
    timeNote: draft.timeNote,
    venue: draft.venue,
    audience: draft.audience,
    description: draft.description,
    imageUrl: draft.imageUrl,
    url: draft.url,
    visitors: estimateVisitors(draft),
    firstSeenAt: previous?.firstSeenAt ?? now,
  }
}

/**
 * 開催中に公式の一覧から消えたイベントを「開催中」として残すのは、残りがこの日数以内のものだけ。
 * 公演は開始と同時に一覧から外されることがあるが、まだ何か月も続く催事が消えたなら取り下げとみなす。
 */
export const ONGOING_KEEP_DAYS = 7

export interface MergeResult {
  events: EventRecord[]
  /** スキーマに合わず捨てたイベントの説明 */
  rejected: string[]
  /** 今回は残したが、次回も見当たらなければ外すイベントの id */
  pendingRemoval: string[]
}

/**
 * 1施設分のマージ。
 *
 * - 今回取得できたもの → 最新の内容で更新（初出日時は引き継ぐ）
 * - 前回あって今回無いもの
 *     - 前回も見当たらなかった（削除待ち）      → 外す
 *     - すでに終了                            → 残す（RETENTION_DAYS を過ぎたら外す）
 *     - 開催中で、残り ONGOING_KEEP_DAYS 日以内 → 残す（公式サイトが開催中の公演を一覧から外すため）
 *     - それ以外（これから開催／まだ長く続く） → 今回は残して削除待ちにする。次回も無ければ外す
 *
 * 1回見当たらないだけでは外さないのは、月ページが一時的に空で返るなどの取得漏れで
 * イベントを消してしまわないため。removeMissingNow を付けると、その猶予なしに外す。
 */
export function mergeFacility(params: {
  previous: readonly EventRecord[]
  /** 前回の実行で「削除待ち」になっていた id */
  previousPending?: ReadonlySet<string>
  drafts: readonly EventDraft[]
  now: string
  today: ISODate
  removeMissingNow?: boolean
}): MergeResult {
  const { previous, drafts, now, today } = params
  const previousPending = params.previousPending ?? new Set<string>()
  const cutoff = addDays(today, -RETENTION_DAYS)
  const ongoingLimit = addDays(today, ONGOING_KEEP_DAYS)
  const previousById = new Map(previous.map((event) => [event.id, event]))
  const merged = new Map<string, EventRecord>()
  const rejected: string[] = []
  const pending = new Set<string>()

  for (const draft of drafts) {
    const id = eventIdOf(draft.facility, draft.key)
    if (merged.has(id)) continue
    const record = toRecord(draft, previousById.get(id), now)
    const issues = findEventIssues(record)
    if (issues.length > 0) {
      rejected.push(`${id} (${draft.title}): ${issues.join(' / ')}`)
      continue
    }
    merged.set(id, record)
  }

  for (const event of previous) {
    if (merged.has(event.id)) continue
    if (previousPending.has(event.id)) continue // 2回続けて見当たらない

    const first = firstDateOf(event)
    const last = lastDateOf(event)
    const ended = last < today
    const endingSoon = first <= today && last <= ongoingLimit
    if (ended || endingSoon) {
      merged.set(event.id, event)
    } else if (!params.removeMissingNow) {
      merged.set(event.id, event)
      pending.add(event.id)
    }
  }

  const events = [...merged.values()].filter((event) => lastDateOf(event) >= cutoff)
  const kept = new Set(events.map((event) => event.id))
  return { events, rejected, pendingRemoval: [...pending].filter((id) => kept.has(id)) }
}

/** 全施設分を、開催日 → 施設 → タイトルの順に安定して並べる（差分を読みやすくするため）。 */
export function sortEvents(events: readonly EventRecord[]): EventRecord[] {
  return [...events].sort(
    (a, b) =>
      firstDateOf(a).localeCompare(firstDateOf(b)) ||
      a.facility.localeCompare(b.facility) ||
      a.title.localeCompare(b.title, 'ja') ||
      a.id.localeCompare(b.id)
  )
}
