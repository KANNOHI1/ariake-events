/**
 * 東京ビッグサイト
 *
 * イベント一覧は10件ずつのページ送り。ページ番号のリンクは5ページ分しか出ないので、
 * リンクは当てにせず、「検索結果N件」に達するまで順番に取得する。
 */
import { createHash } from 'node:crypto'
import * as cheerio from 'cheerio'
import { makeISODate, type Audience } from '@ariake/shared'
import { classifyBigSightEvent } from '../lib/category'
import { cleanText, hasClockTime, textOrNull, toAbsoluteUrl } from '../lib/text'
import type { EventDraft, Source, SourceContext, SourceResult } from './types'
import { splitStatus } from './types'

const FACILITY = 'tokyo-big-sight' as const
const ORIGIN = 'https://www.bigsight.jp'
const LIST_URL = `${ORIGIN}/visitor/event/`
const MAX_PAGES = 60

export const pageUrl = (page: number): string =>
  page === 1 ? LIST_URL : `${ORIGIN}/visitor/event/search.php?page=${page}`

const AUDIENCE_LABELS: Record<string, Audience> = {
  一般: 'general',
  商談: 'business',
  '商談/一般': 'mixed',
  '一般/商談': 'mixed',
  関係者のみ: 'closed',
}

const NEW_TAB_NOTICE = /新規タブで開きます/g
const FULL_DATE = /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/g

const text = (value: string): string => cleanText(value.replace(NEW_TAB_NOTICE, ''))

export interface BigSightPageResult {
  drafts: EventDraft[]
  /** 「検索結果N件」の N。読み取れなければ null。 */
  totalCount: number | null
  /** このページに並んでいた件数（読み取れなかったものも含む） */
  itemCount: number
  warnings: string[]
}

export function parseBigSightPage(html: string): BigSightPageResult {
  const $ = cheerio.load(html)
  const drafts: EventDraft[] = []
  const warnings: string[] = []

  const totalMatch = /検索結果\s*(\d+)\s*件/.exec($('body').text())
  const totalCount = totalMatch ? Number(totalMatch[1]) : null
  const articles = $('article.lyt-event-01')

  articles.each((_, el) => {
    const $el = $(el)
    const titleLink = $el.find('h3 a').first()
    const rawTitle = text(titleLink.length > 0 ? titleLink.text() : $el.find('h3').first().text())
    if (!rawTitle) {
      warnings.push('タイトルの無い項目')
      return
    }

    const info = new Map<string, string>()
    $el.find('dl > div').each((_, row) => {
      const label = text($(row).find('dt').first().text())
      if (label) info.set(label, text($(row).find('dd').first().text()))
    })

    const dates = [...(info.get('開催期間') ?? '').matchAll(FULL_DATE)]
      .map((m) => makeISODate(Number(m[1]), Number(m[2]), Number(m[3])))
      .filter((d): d is string => d !== null)
    const start = dates[0]
    const end = dates[dates.length - 1]
    if (!start || !end || start > end) {
      warnings.push(`開催期間を読み取れない: ${rawTitle} (${info.get('開催期間') ?? '記載なし'})`)
      return
    }

    const audience = AUDIENCE_LABELS[(info.get('入場区分') ?? '').replace(/\s+/g, '')] ?? null
    const timeText = info.get('開催時間') ?? ''
    const { title, status } = splitStatus(rawTitle)

    drafts.push({
      facility: FACILITY,
      // 公式サイトに識別子が無いので、名称と会期から作る。【開催中止】が付いても同じ識別子になるよう、
      // 印を外した名称を使う（別の識別子になると、中止前のレコードが残ってしまう）。
      key: createHash('sha1').update(`${title}|${start}|${end}`).digest('hex').slice(0, 12),
      title,
      performers: null,
      category: classifyBigSightEvent(audience),
      status,
      periods: [{ start, end }],
      times: {},
      timeNote: hasClockTime(timeText) ? timeText : null,
      venue: textOrNull(info.get('利用施設')),
      audience,
      description: textOrNull(text($el.children('p').first().text())),
      imageUrl: toAbsoluteUrl($el.find('.img img').first().attr('src'), ORIGIN),
      url: toAbsoluteUrl(titleLink.attr('href'), ORIGIN) ?? LIST_URL,
    })
  })

  return { drafts, totalCount, itemCount: articles.length, warnings }
}

async function collect(ctx: SourceContext): Promise<SourceResult> {
  const byKey = new Map<string, EventDraft>()
  const warnings: string[] = []
  let totalCount: number | null = null
  let itemCount = 0
  let pages = 0

  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = parseBigSightPage(await ctx.fetchText(pageUrl(page)))
    if (page === 1) totalCount = result.totalCount
    if (result.itemCount === 0) break
    pages = page
    itemCount += result.itemCount
    warnings.push(...result.warnings)
    for (const draft of result.drafts) byKey.set(draft.key, draft)
    if (totalCount !== null && itemCount >= totalCount) break
  }

  const problems: string[] = []
  if (totalCount === null) {
    problems.push('「検索結果N件」の表示を読み取れない（ページ構造が変わった可能性）')
  } else if (itemCount !== totalCount) {
    problems.push(`公式サイトの表示は ${totalCount} 件だが、取得できたのは ${itemCount} 件`)
  }

  ctx.log(`東京ビッグサイト: ${pages} ページ・${itemCount} 件掲載 → ${byKey.size} 件`)
  return { drafts: [...byKey.values()], problems, warnings }
}

export const tokyoBigSightSource: Source = { facility: FACILITY, collect }
