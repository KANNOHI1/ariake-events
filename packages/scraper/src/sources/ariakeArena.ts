/**
 * 有明アリーナ
 *
 * 月別ページ（当月〜4か月先）に、その月の全公演が掲載される。
 * 日付は "11.28 SAT" のように年が無いので、月ナビの年月を基準に年を補う。
 */
import * as cheerio from 'cheerio'
import { datesToPeriods, eachDay, makeISODate, type ISODate } from '@ariake/shared'
import { classifyStageEvent } from '../lib/category'
import { cleanText, hasClockTime, toAbsoluteUrl } from '../lib/text'
import type { EventDraft, Source, SourceContext, SourceResult } from './types'
import { splitStatusOf } from './types'

const FACILITY = 'ariake-arena' as const
const ORIGIN = 'https://ariake-arena.tokyo'
const TOP_URL = `${ORIGIN}/event/`

export interface MonthPage {
  url: string
  year: number
  month: number
}

/** 月ナビ（年・月・リンク）を読む。 */
export function parseMonthNav(html: string): MonthPage[] {
  const $ = cheerio.load(html)
  const pages = new Map<string, MonthPage>()
  $('a[href]').each((_, el) => {
    const $a = $(el)
    const year = Number($a.find('.year').first().text())
    const month = Number($a.find('.month_number').first().text())
    const url = toAbsoluteUrl($a.attr('href'), ORIGIN)
    if (!url || !Number.isInteger(year) || !Number.isInteger(month) || year < 2000 || month < 1 || month > 12) return
    if (!new URL(url).pathname.startsWith('/event/')) return
    pages.set(url, { url, year, month })
  })
  return [...pages.values()]
}

/** 月ページの年月にいちばん近くなるように、月日へ年を補う。 */
export function resolveYear(page: { year: number; month: number }, month: number): number {
  const base = page.year * 12 + page.month
  let best = page.year
  for (const candidate of [page.year - 1, page.year, page.year + 1]) {
    if (Math.abs(candidate * 12 + month - base) < Math.abs(best * 12 + month - base)) best = candidate
  }
  return best
}

const MONTH_DAY = /^(\d{1,2})\.(\d{1,2})(?!\d)/
const RANGE_MARK = /[-‐–—−~〜～]\s*$/

/**
 * 日付欄（"10.31 SAT" / "11.1 SUN" や "1.28 THU -" / "1.31 SUN"）を開催日の集合にする。
 * 末尾に "-" が付いた日付は、次の日付までの連続開催を表す。
 */
export function parseEventDays(spans: readonly string[], page: { year: number; month: number }): ISODate[] {
  const dates = new Set<ISODate>()
  let rangeStart: ISODate | null = null

  for (const raw of spans) {
    const text = cleanText(raw)
    const m = MONTH_DAY.exec(text)
    if (!m) continue
    const month = Number(m[1])
    const date = makeISODate(resolveYear(page, month), month, Number(m[2]))
    if (!date) continue

    if (rangeStart !== null && rangeStart <= date) {
      for (const d of eachDay(rangeStart, date)) dates.add(d)
    } else {
      dates.add(date)
    }
    rangeStart = RANGE_MARK.test(text) ? date : null
  }
  return [...dates].sort()
}

/**
 * 「公演時間」欄を日付ごとに分ける。
 *   "11.28 Sat 開場 16:00 / 開演 17:00"          → その日の時刻
 *   "11.18 Wed" の次の行 "①開場 13:00 / …"        → 直前の日付の時刻
 *   日付の無い "開場16:30 / 開演18:00"            → 全日共通
 */
export function parseShowTimes(
  lines: readonly string[],
  eventDates: readonly ISODate[],
  page: { year: number; month: number }
): { times: Record<ISODate, string>; timeNote: string | null } {
  const known = new Set(eventDates)
  const byDate = new Map<ISODate, string[]>()
  const general: string[] = []
  let current: ISODate | null = null

  for (const raw of lines) {
    const line = cleanText(raw)
    if (!line) continue
    const m = MONTH_DAY.exec(line)
    const month = m ? Number(m[1]) : 0
    const date = m ? makeISODate(resolveYear(page, month), month, Number(m[2])) : null
    if (m && date && known.has(date)) {
      current = date
      // 日付と曜日（"Sat" "SAT." など）を除いた残りが時刻
      const rest = line.slice(m[0].length).replace(/^\s*[A-Za-z]{2,4}\.?(?=\s|$)/, '').trim()
      const list = byDate.get(date) ?? []
      if (rest) list.push(rest)
      byDate.set(date, list)
    } else if (current) {
      byDate.get(current)?.push(line)
    } else {
      general.push(line)
    }
  }

  const times: Record<ISODate, string> = {}
  for (const [date, parts] of byDate) {
    const text = parts.join(' ')
    if (hasClockTime(text)) times[date] = text
  }
  const generalText = general.join(' ')
  return { times, timeNote: hasClockTime(generalText) ? generalText : null }
}

/** 公演名欄と副題欄から、タイトルと出演者を決める。 */
export function resolveNames(name: string, subTitle: string): { title: string; performers: string | null } {
  if (!subTitle || subTitle === name) return { title: name || subTitle, performers: null }
  if (!name) return { title: subTitle, performers: null }
  if (/^出演者?\s*[:：は]/.test(subTitle) || subTitle.startsWith('出演')) {
    const stripped = subTitle.replace(/^出演者?\s*[:：]\s*/, '')
    const isPointer = /ご確認ください|ご覧ください/.test(subTitle)
    return { title: name, performers: isPointer || !stripped ? null : stripped }
  }
  return { title: subTitle, performers: name }
}

export interface ArenaPageResult {
  drafts: EventDraft[]
  warnings: string[]
  /** 月ナビがある = 公演一覧のページとして読めている（メンテナンス画面などではない） */
  hasMonthNav: boolean
}

export function parseArenaPage(html: string, page: MonthPage): ArenaPageResult {
  const $ = cheerio.load(html)
  const drafts: EventDraft[] = []
  const warnings: string[] = []
  const hasMonthNav = parseMonthNav(html).length > 0

  $("li[id^='detail-']").each((_, el) => {
    const $el = $(el)
    const key = ($el.attr('id') ?? '').replace(/^detail-/, '')
    // 【公演中止】は見出し（アーティスト名）側に付くことも、副題（ツアー名）側に付くこともある
    const marked = splitStatusOf(
      cleanText($el.find('.event_name p').first().text()),
      cleanText($el.find('p.sub_title').first().text())
    )
    const [name = '', subTitle = ''] = marked.texts
    if (!key || (!name && !subTitle)) {
      warnings.push(`${page.url}: 名称の無い項目 (${$el.attr('id') ?? 'id無し'})`)
      return
    }

    const spans = $el
      .find('.event_day span')
      .map((_, span) => $(span).text())
      .get()
    const dates = parseEventDays(spans, page)
    if (dates.length === 0) {
      warnings.push(`${page.url}#detail-${key}: 開催日を読み取れない (${name || subTitle})`)
      return
    }

    const rows = new Map<string, cheerio.Cheerio<any>>()
    $el.find('table.detail_table tr').each((_, tr) => {
      rows.set(cleanText($(tr).find('th').first().text()), $(tr).find('td').first())
    })
    const timeCell = rows.get('公演時間')
    const timeLines = timeCell ? (timeCell.html() ?? '').split(/<br\s*\/?>/i).map((part) => cheerio.load(part).text()) : []
    const { times, timeNote } = parseShowTimes(timeLines, dates, page)

    const names = resolveNames(name, subTitle)
    const { title } = names
    const status = marked.status
    const officialUrl = toAbsoluteUrl($el.find('tr.url_area a').first().attr('href'), ORIGIN)
    // 画像は予約システムの転送 URL（…/rails/active_storage/blobs/redirect/…）。この URL 自体は
    // 期限が無く、開くたびに5分間有効な配信 URL へ転送される。転送先ではなく、この URL を持つ。
    const imageUrl = toAbsoluteUrl($el.find('figure img').first().attr('src'), ORIGIN)

    drafts.push({
      facility: FACILITY,
      key,
      title,
      performers: names.performers,
      category: classifyStageEvent({ title, performers: names.performers }),
      status,
      periods: datesToPeriods(dates),
      times,
      timeNote,
      venue: null,
      audience: null,
      description: null,
      imageUrl,
      url: officialUrl ?? page.url,
    })
  })

  return { drafts, warnings, hasMonthNav }
}

async function collect(ctx: SourceContext): Promise<SourceResult> {
  const topHtml = await ctx.fetchText(TOP_URL)
  const pages = parseMonthNav(topHtml)
  if (pages.length === 0) {
    return { drafts: [], problems: ['月ナビを読み取れない（ページ構造が変わった可能性）'], warnings: [] }
  }

  const byKey = new Map<string, EventDraft>()
  const warnings: string[] = []
  const problems: string[] = []
  for (const page of pages) {
    const html = page.url === TOP_URL ? topHtml : await ctx.fetchText(page.url)
    const parsed = parseArenaPage(html, page)
    // 月ページが公演一覧として読めていないのに「0件」として扱うと、その月の公演を消してしまう
    if (!parsed.hasMonthNav) problems.push(`${page.url}: 公演一覧のページとして読み取れない`)
    warnings.push(...parsed.warnings)
    // 月またぎの公演は2つの月ページに出る。先に出た方（開始月側）を採用する
    for (const draft of parsed.drafts) if (!byKey.has(draft.key)) byKey.set(draft.key, draft)
  }

  ctx.log(`有明アリーナ: ${pages.length} か月分 → 公演 ${byKey.size} 件`)
  return { drafts: [...byKey.values()], problems, warnings }
}

export const ariakeArenaSource: Source = { facility: FACILITY, collect }
