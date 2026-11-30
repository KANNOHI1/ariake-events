import { getFacility, type Dataset } from '@ariake/shared'
import { formatTimestamp } from '../lib/format'
import { AlertIcon } from './icons'

interface Props {
  dataset: Dataset
  now: Date
}

/** 更新は1日2回。これを超えて止まっていたら利用者に知らせる（イベント情報・バス時刻表の両方で使う）。 */
export const STALE_AFTER_MS = 30 * 60 * 60 * 1000

/** データが古い・取得できていない施設があるとき、その事実を画面上部に出す。 */
export function buildNotices(dataset: Dataset, now: Date): string[] {
  const notices: string[] = []

  if (now.getTime() - Date.parse(dataset.generatedAt) > STALE_AFTER_MS) {
    notices.push(`情報の自動更新が止まっています（最終更新 ${formatTimestamp(dataset.generatedAt)}）。`)
  }
  for (const source of dataset.sources) {
    if (source.ok) continue
    const name = getFacility(source.facility).name
    notices.push(
      source.lastSuccessAt
        ? `${name}の最新情報を取得できていません（${formatTimestamp(source.lastSuccessAt)} 時点の内容を表示中）。`
        : `${name}の情報を取得できていません。`
    )
  }
  return notices
}

export default function DataNotice({ dataset, now }: Props) {
  const notices = buildNotices(dataset, now)
  if (notices.length === 0) return null

  return (
    <div role="status" className="mx-4 mt-3 flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
      <AlertIcon size={18} className="mt-0.5 shrink-0 text-amber-600" />
      <div className="space-y-1">
        {notices.map((notice) => (
          <p key={notice}>{notice}</p>
        ))}
        <p className="text-xs text-amber-800">最新の情報は各施設の公式サイトで確認してください。</p>
      </div>
    </div>
  )
}
