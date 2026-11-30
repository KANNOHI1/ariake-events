/**
 * TOYOTA ARENA TOKYO
 *
 * 月別ページは /events/?year=YYYY&month=MM で直接開ける（ボタン操作は不要）。
 * 1日 = 1項目で掲載され、「設営日」「PRIVATE」など一般公開されない利用も同じ一覧に混ざる。
 * クラス名は Tailwind のユーティリティで変わりやすいので、日付表記を手がかりに項目を見つける。
 */
import { createHash } from 'node:crypto'
import * as cheerio from 'cheerio'
import { makeISODate, shiftMonth, splitISODate } from '@ariake/shared'
import { classifyStageEvent } from '../lib/category'
import { cleanText, hasClockTime, textOrNull, toAbsoluteUrl } from '../lib/text'
import type { EventDraft, Source, SourceContext, SourceResult } from './types'
import { splitStatus } from './types'

const FACILITY = 'toyota-arena-tokyo' as const
const ORIGIN = 'https://www.toyota-arena-tokyo.jp'
const MONTHS_AHEAD = 12

const DATE_LABEL = /^(\d{4})\.(\d{1,2})\.(\d{1,2})\s*[（(].[）)]$/
const NON_PUBLIC_TITLE = /^(?:設営日|撤去日|PRIVATE|プライベート)$/i
const EVENT_PATH = /^\/events\/([A-Za-z0-9_-]+)\/?$/

const pad2 = (n: number): string => String(n).padStart(2, '0')

export const monthUrl = (year: number, month: number): string =>
  `${ORIGIN}/events/?year=${year}&month=${pad2(month)}`

/** next/image のプロキシ URL から元画像の URL を取り出し、表示用に縮小指定を付ける。 */
function resolveImageUrl(src: string | undefined): string | null {
  const absolute = toAbsoluteUrl(src, ORIGIN)
  if (!absolute) return null
  const url = new URL(absolute)
  const original = url.pathname.startsWith('/_next/image') ? url.searchParams.get('url') : absolute
  const resolved = toAbsoluteUrl(original, ORIGIN)
  if (!resolved) return null
  if (new URL(resolved).host === 'images.microcms-assets.io') {
    return `${resolved.split('?')[0]}?w=640&q=75&fm=webp`
  }
  return resolved
}

export interface ToyotaPageResult {
  drafts: EventDraft[]
  /** 一覧にあったが一般公開ではない項目（設営日・PRIVATE）の数 */
  nonPublic: number
  warnings: string[]
  /** 月の切り替えボタンがある = 公演一覧のページとして読めている（メンテナンス画面などではない） */
  hasMonthNav: boolean
}

const MONTH_BUTTON = /\d{4}\D*\d{1,2}月/

export function parseToyotaPage(html: string, pageUrl: string): ToyotaPageResult {
  const $ = cheerio.load(html)
  const drafts: EventDraft[] = []
  const warnings: string[] = []
  let nonPublic = 0
  const hasMonthNav = $('button').filter((_, button) => MONTH_BUTTON.test($(button).text())).length > 0

  $('li').each((_, el) => {
    const $li = $(el)
    // 日付ラベル（"2026.11.29(日)"）を直接持つ li だけが公演項目
    const dateSpan = $li
      .find('span')
      .filter((_, span) => DATE_LABEL.test(cleanText($(span).text())))
      .first()
    if (dateSpan.length === 0 || $li.find('li').length > 0) return

    const m = DATE_LABEL.exec(cleanText(dateSpan.text()))
    const date = m ? makeISODate(Number(m[1]), Number(m[2]), Number(m[3])) : null
    if (!date) return

    const paragraphs = $li.find('p')
    const titleP = paragraphs.first()
    const rawTitle = cleanText(
      titleP
        .contents()
        .filter((_, node) => node.type === 'text')
        .text()
    )
    const href = $li.find('a[href]').first().attr('href')

    if (!rawTitle) {
      warnings.push(`${pageUrl}: ${date} にタイトルの無い項目`)
      return
    }
    if (!href || NON_PUBLIC_TITLE.test(rawTitle)) {
      nonPublic++
      return
    }

    const performers = textOrNull(
      cleanText(titleP.find('span').first().text()).replace(/^(?:アーティスト|出演者?)\s*[:：]\s*/, '')
    )
    const timeText = cleanText(paragraphs.eq(1).find('span').first().text())
    const venue = textOrNull(
      dateSpan
        .siblings('span')
        .map((_, span) => cleanText($(span).text()))
        .get()
        .join(' ')
    )

    const { title, status } = splitStatus(rawTitle)
    const url = toAbsoluteUrl(href, ORIGIN) ?? pageUrl
    const parsedUrl = new URL(url)
    const internalEvent = parsedUrl.origin === ORIGIN ? EVENT_PATH.exec(parsedUrl.pathname) : null
    // 詳細ページの無い項目は、日付と名称から識別子を作る。【公演中止】が付いても同じ識別子になるよう、
    // 印を外した名称を使う（別の識別子になると、中止前のレコードが残ってしまう）。
    const key = internalEvent?.[1] ?? `x${createHash('sha1').update(`${date}|${title}`).digest('hex').slice(0, 10)}`
    // 施設自身の案内ページ（館内ツアーなど）は集客イベントとして数えない
    const isFacilityPage = parsedUrl.origin === ORIGIN && !internalEvent

    drafts.push({
      facility: FACILITY,
      key,
      title,
      performers,
      category: classifyStageEvent({ title, performers, timeText }),
      status,
      periods: [{ start: date, end: date }],
      times: hasClockTime(timeText) ? { [date]: timeText } : {},
      timeNote: null,
      venue,
      audience: null,
      description: null,
      imageUrl: resolveImageUrl($li.find('img').last().attr('src')),
      url: internalEvent ? `${ORIGIN}/events/${key}/` : url,
      ...(isFacilityPage ? { noCrowd: true } : {}),
    })
  })

  return { drafts, nonPublic, warnings, hasMonthNav }
}

async function collect(ctx: SourceContext): Promise<SourceResult> {
  const { year, month } = splitISODate(ctx.today)
  const byKey = new Map<string, EventDraft>()
  const warnings: string[] = []
  const problems: string[] = []
  let nonPublic = 0
  let listedItems = 0

  for (let offset = -1; offset <= MONTHS_AHEAD; offset++) {
    const target = shiftMonth(year, month, offset)
    const url = monthUrl(target.year, target.month)
    const page = parseToyotaPage(await ctx.fetchText(url), url)
    // 月ページが公演一覧として読めていないのに「0件」として扱うと、その月の公演を消してしまう
    if (!page.hasMonthNav) problems.push(`${url}: 公演一覧のページとして読み取れない`)
    warnings.push(...page.warnings)
    nonPublic += page.nonPublic
    listedItems += page.drafts.length + page.nonPublic
    for (const draft of page.drafts) byKey.set(draft.key, draft)
  }

  ctx.log(`TOYOTA ARENA TOKYO: 掲載 ${listedItems} 件 → 公演 ${byKey.size} 件、設営日・非公開 ${nonPublic} 件`)
  if (listedItems === 0) problems.push('どの月にも項目が見つからない（ページ構造が変わった可能性）')
  return { drafts: [...byKey.values()], problems, warnings }
}

export const toyotaArenaTokyoSource: Source = { facility: FACILITY, collect }
