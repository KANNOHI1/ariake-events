'use client'

import type { EventRecord } from '@ariake/shared'
import { TICKET_PLATFORMS, buildTicketQuery } from '../lib/ticketSearch'
import Sheet from './Sheet'

interface Props {
  event: EventRecord
  open: boolean
  onClose: () => void
}

/** チケット販売サイト3社での検索リンク。 */
export default function TicketDialog({ event, open, onClose }: Props) {
  const query = buildTicketQuery(event)

  return (
    <Sheet open={open} onClose={onClose} title="チケットを探す" subtitle={event.title}>
      <p className="mb-3 text-xs text-slate-500">
        検索語: <span className="font-medium text-slate-700">{query}</span>
      </p>
      <div className="flex flex-col gap-2">
        {TICKET_PLATFORMS.map((platform) => (
          <a
            key={platform.id}
            href={platform.buildUrl(query)}
            target="_blank"
            rel="noopener noreferrer"
            className={`rounded-xl px-4 py-3 text-center text-sm font-bold text-white transition-opacity hover:opacity-90 ${platform.color}`}
          >
            {platform.name}で探す
          </a>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        各社の検索結果ページを開きます。発売前・取り扱いの無い公演は見つからないことがあります。販売元と入場方法は公演の公式サイトで確認してください。
      </p>
    </Sheet>
  )
}
