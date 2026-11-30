/**
 * 有明ガーデン
 *
 * 「イベント／特集」一覧（1ページ）に全件が並ぶ。開催期間は各カードの data-periods 属性に
 * JSON で入っている（飛び石開催は複数の期間になる）。
 */
import * as cheerio from 'cheerio'
import { isISODate, normalizePeriods, type Period } from '@ariake/shared'
import { classifyGardenEvent } from '../lib/category'
import { cleanText, toAbsoluteUrl } from '../lib/text'
import type { EventDraft, Source, SourceContext, SourceResult } from './types'
import { splitStatus } from './types'

const FACILITY = 'ariake-garden' as const
const ORIGIN = 'https://ariake.shopping-sumitomo-rd.com'
const LIST_URL = `${ORIGIN}/event/`

/** タイトル先頭の「＜11/29更新＞」は記事の更新告知で、イベント名ではない */
const UPDATE_MARKER = /^[＜<]\s*\d{1,2}\s*[/／]\s*\d{1,2}\s*更新\s*[＞>]\s*/

function parsePeriodsAttribute(raw: string | undefined): Period[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item): Period[] => {
      const start = (item as { start?: unknown })?.start
      const end = (item as { end?: unknown })?.end
      return isISODate(start) && isISODate(end) && start <= end ? [{ start, end }] : []
    })
  } catch {
    return []
  }
}

export interface GardenPageResult {
  drafts: EventDraft[]
  /** 「全N件」の N。読み取れなければ null。 */
  totalCount: number | null
  itemCount: number
  /** 開催期間の無い記事（常設の特集など）の数 */
  undated: number
  warnings: string[]
}

export function parseGardenPage(html: string): GardenPageResult {
  const $ = cheerio.load(html)
  const drafts: EventDraft[] = []
  const warnings: string[] = []
  let undated = 0

  const countText = cleanText($('.articleCount01').first().text())
  const countMatch = /(\d+)/.exec(countText)
  const totalCount = countMatch ? Number(countMatch[1]) : null
  const cards = $('article[data-periods], article.card02')

  cards.each((_, el) => {
    const $el = $(el)
    const link = $el.find('a[href]').first()
    const url = toAbsoluteUrl(link.attr('href'), ORIGIN)
    const rawTitle = cleanText($el.find('h2, h3').first().text()).replace(UPDATE_MARKER, '')
    const key = url ? new URL(url).pathname.split('/').filter(Boolean).pop() : undefined
    if (!url || !key || !rawTitle) {
      warnings.push(`リンクまたはタイトルの無いカード: ${rawTitle || '(無題)'}`)
      return
    }

    let periods = parsePeriodsAttribute($el.attr('data-periods'))
    if (periods.length === 0) {
      // 予備: 表示用の <time datetime> を開始・終了の組として読む
      const stamps = $el
        .find('time[datetime]')
        .map((_, time) => $(time).attr('datetime') ?? '')
        .get()
        .filter(isISODate)
      for (let i = 0; i + 1 < stamps.length; i += 2) {
        const start = stamps[i] as string
        const end = stamps[i + 1] as string
        if (start <= end) periods.push({ start, end })
      }
      if (stamps.length === 1) periods.push({ start: stamps[0] as string, end: stamps[0] as string })
    }
    periods = normalizePeriods(periods)
    if (periods.length === 0) {
      undated++
      return
    }

    const labels = $el
      .find('.label01 li')
      .map((_, li) => cleanText($(li).text()))
      .get()
      .filter(Boolean)
    const { title, status } = splitStatus(rawTitle)

    drafts.push({
      facility: FACILITY,
      key,
      title,
      performers: null,
      category: classifyGardenEvent(labels),
      status,
      periods,
      times: {},
      timeNote: null,
      venue: null,
      audience: null,
      description: null,
      imageUrl: toAbsoluteUrl($el.find('img').first().attr('src'), ORIGIN),
      url,
    })
  })

  return { drafts, totalCount, itemCount: cards.length, undated, warnings }
}

async function collect(ctx: SourceContext): Promise<SourceResult> {
  const page = parseGardenPage(await ctx.fetchText(LIST_URL))
  const problems: string[] = []
  if (page.totalCount === null) {
    problems.push('「全N件」の表示を読み取れない（ページ構造が変わった可能性）')
  } else if (page.itemCount !== page.totalCount) {
    // 件数が合わない = ページ送りが増えた等で、一覧を取り切れていない
    problems.push(`公式サイトの表示は ${page.totalCount} 件だが、取得できたのは ${page.itemCount} 件`)
  }

  ctx.log(`有明ガーデン: 掲載 ${page.itemCount} 件 → ${page.drafts.length} 件、期間の無い特集 ${page.undated} 件`)
  return { drafts: page.drafts, problems, warnings: page.warnings }
}

export const ariakeGardenSource: Source = { facility: FACILITY, collect }
