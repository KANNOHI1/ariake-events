import { FACILITIES, type Dataset } from '@ariake/shared'
import { formatTimestamp } from '../lib/format'

interface Props {
  dataset: Dataset
}

/** 情報の出どころ・更新時刻・推計である旨を明記する。 */
export default function SiteFooter({ dataset }: Props) {
  return (
    <footer className="mx-auto mt-6 max-w-5xl space-y-2 px-4 pb-6 text-xs leading-relaxed text-slate-500">
      <p>
        イベント情報の最終更新 <time dateTime={dataset.generatedAt}>{formatTimestamp(dataset.generatedAt)}</time>
        （1日2回、各施設の公式サイトから自動取得）
      </p>
      <p>
        掲載しているのは各施設の公式サイトに載っているイベントです。混雑予想と想定来場者数は、収容人数や使用ホール数からの推計で、実際の人出とは異なる場合があります。日時・内容は変更されることがあるため、お出かけ前に公式サイトで確認してください。
      </p>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {FACILITIES.map((facility) => (
          <li key={facility.id}>
            <a href={facility.officialUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-slate-700">
              {facility.name}
            </a>
          </li>
        ))}
      </ul>
    </footer>
  )
}
