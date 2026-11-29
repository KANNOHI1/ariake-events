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

export interface MergeResult {
  events: EventRecord[]
  /** スキーマに合わず捨てたイベントの説明 */
  rejected: string[]
}

/**
 * 1施設分のマージ。
 *
 * - 今回取得できたもの          → 最新の内容で更新（初出日時は引き継ぐ）
 * - 前回あって今回無いもの
 *     - すでに終了              → 保持（RETENTION_DAYS を過ぎたら削除）
 *     - 開催中（今日が期間内）  → 保持（公式サイトが開催中の公演を一覧から外すため）
 *     - これから開催            → 削除（公式サイトから取り下げられた）
 */
export function mergeFacility(params: {
  previous: readonly EventRecord[]
  drafts: readonly EventDraft[]
  now: string
  today: ISODate
}): MergeResult {
  const { previous, drafts, now, today } = params
  const cutoff = addDays(today, -RETENTION_DAYS)
  const previousById = new Map(previous.map((event) => [event.id, event]))
  const merged = new Map<string, EventRecord>()
  const rejected: string[] = []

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
    const stillRelevant = firstDateOf(event) <= today // 終了済み、または開催中
    if (stillRelevant) merged.set(event.id, event)
  }

  const events = [...merged.values()].filter((event) => lastDateOf(event) >= cutoff)
  return { events, rejected }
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
