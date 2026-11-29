/**
 * 東京ガーデンシアター
 *
 * 公式の「イベント一覧」は、開催が始まった公演を一覧から外す（当日・開催中の公演が消える）。
 * そのため一覧だけに頼らず、公式カレンダーが使っている API（日付 → 詳細ページ）で
 * 当月の過去日も含めて詳細ページを洗い出し、日付・時刻は詳細ページから読む。
 */
import * as cheerio from 'cheerio'
import { datesToPeriods, eachDay, makeISODate, shiftMonth, splitISODate, type ISODate } from '@ariake/shared'
import { classifyStageEvent } from '../lib/category'
import { cleanText, toAbsoluteUrl } from '../lib/text'
import type { EventDraft, Source, SourceContext, SourceResult } from './types'
import { splitStatusOf } from './types'

const FACILITY = 'tokyo-garden-theater' as const
const ORIGIN = 'https://www.shopping-sumitomo-rd.com'
const BASE = `${ORIGIN}/tokyo_garden_theater`
const DETAIL_PATH = /\/tokyo_garden_theater\/schedule\/(\d+)\/?$/

/** 何か月先まで見るか（公式の月ナビは約半年先まで。余裕を持たせる） */
const MONTHS_AHEAD = 12

const pad2 = (n: number): string => String(n).padStart(2, '0')

export function detailKeyOf(url: string): string | null {
  return DETAIL_PATH.exec(new URL(url, ORIGIN).pathname)?.[1] ?? null
}

/** カレンダー API の応答（{"2026-11-1": "https://…/schedule/5472/"}）を、詳細ページ番号 → 日付の集合にする。 */
export function parseCalendarApi(json: string): Map<string, Set<ISODate>> {
  const parsed: unknown = JSON.parse(json)
  const byKey = new Map<string, Set<ISODate>>()
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return byKey

  for (const [rawDate, url] of Object.entries(parsed)) {
    if (typeof url !== 'string') continue
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(rawDate)
    const key = detailKeyOf(url)
    const date = m ? makeISODate(Number(m[1]), Number(m[2]), Number(m[3])) : null
    if (!key || !date) continue
    const dates = byKey.get(key) ?? new Set<ISODate>()
    dates.add(date)
    byKey.set(key, dates)
  }
  return byKey
}

/** 一覧ページとして読めているか（月ナビがあるか）。メンテナンス画面などを「0件」と取り違えないために見る。 */
export function isListPage(html: string): boolean {
  return cheerio.load(html)('ul.nav_scheduleMonthLink a[href]').length > 0
}

/** 一覧ページから詳細ページ番号を拾う。 */
export function parseListKeys(html: string): string[] {
  const $ = cheerio.load(html)
  const keys = new Set<string>()
  $("li[class*='event_'] a[href]").each((_, el) => {
    const href = $(el).attr('href')
    const key = href ? detailKeyOf(href) : null
    if (key) keys.add(key)
  })
  return [...keys]
}

/** "【開場】17:00 【開演】18:00" → "開場 17:00 / 開演 18:00" */
function formatTimes(raw: string): string {
  const labelled = [...raw.matchAll(/【([^】]+)】\s*([0-9０-９]{1,2}[:：][0-9０-９]{2})/g)].map(
    (m) => `${m[1]} ${m[2]}`
  )
  return labelled.length > 0 ? labelled.join(' / ') : cleanText(raw)
}

export type DetailResult =
  | { kind: 'event'; draft: EventDraft }
  | { kind: 'private' }
  | { kind: 'unreadable'; reason: string }

/**
 * 詳細ページを読む。
 * @param calendarDates カレンダー API がこのページに結び付けていた日付（照合・補完用）
 */
export function parseDetail(html: string, url: string, calendarDates: Iterable<ISODate> = []): DetailResult {
  const key = detailKeyOf(url)
  if (!key) return { kind: 'unreadable', reason: 'URL から番号を読み取れない' }

  const $ = cheerio.load(html)
  const article = $('article.schedule_single')
  if (article.length === 0) return { kind: 'unreadable', reason: '詳細ページの本文が見つからない' }

  // 【公演中止】は出演者欄・公演名欄のどちらに付いていても状態として読む
  const marked = splitStatusOf(
    cleanText(article.find('h2.title').first().text()),
    cleanText(article.find('.program .info .eventTitle').first().text())
  )
  const [performersText = '', titleText = ''] = marked.texts
  const status = marked.status
  if (/^private$/i.test(performersText) || /^private$/i.test(titleText)) return { kind: 'private' }

  const title = titleText || performersText
  if (!title) return { kind: 'unreadable', reason: 'タイトルが空' }
  const performers = titleText && performersText && performersText !== titleText ? performersText : null

  // 「OPEN / START」欄: 1行 = 1公演。"2026 / 11 / 29 (日)　【開演】13:00"
  const timesByDate = new Map<ISODate, string[]>()
  article.find('.program .info .data dd').each((_, dd) => {
    const line = cleanText($(dd).text())
    const m = /^(\d{4})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:[（(][^）)]*[）)])?\s*(.*)$/.exec(line)
    if (!m) return
    const date = makeISODate(Number(m[1]), Number(m[2]), Number(m[3]))
    if (!date) return
    const list = timesByDate.get(date) ?? []
    const text = formatTimes(m[4] ?? '')
    if (text) list.push(text)
    timesByDate.set(date, list)
  })

  // ページ上部の日付（開始日と終了日）
  const headerDates: ISODate[] = []
  article.find('.date_single-sche .ymd').each((_, el) => {
    const date = makeISODate(
      Number($(el).find('.y').text()),
      Number($(el).find('.m').text()),
      Number($(el).find('.d').text())
    )
    if (date) headerDates.push(date)
  })
  headerDates.sort()

  const dates = new Set<ISODate>([...timesByDate.keys(), ...calendarDates])
  if (dates.size === 0 && headerDates.length > 0) {
    const first = headerDates[0] as ISODate
    const last = headerDates[headerDates.length - 1] as ISODate
    for (const d of eachDay(first, last)) dates.add(d)
  }
  if (dates.size === 0) return { kind: 'unreadable', reason: '開催日を読み取れない' }

  const times: Record<ISODate, string> = {}
  for (const [date, list] of timesByDate) {
    if (list.length > 0) times[date] = list.join(' ／ ')
  }

  const tag = cleanText(article.find('.program .info .tag').first().text())
  const imageUrl = toAbsoluteUrl(article.find('.program .photo img').first().attr('src'), ORIGIN)

  return {
    kind: 'event',
    draft: {
      facility: FACILITY,
      key,
      title,
      performers,
      category: classifyStageEvent({ title, performers, tag }),
      status,
      periods: datesToPeriods(dates),
      times,
      timeNote: null,
      venue: null,
      audience: null,
      description: null,
      imageUrl,
      url: `${BASE}/schedule/${key}/`,
    },
  }
}

async function collect(ctx: SourceContext): Promise<SourceResult> {
  const { year, month } = splitISODate(ctx.today)
  const calendar = new Map<string, Set<ISODate>>()
  const keys = new Set<string>()
  const problems: string[] = []

  // 前月（月またぎの公演を拾う）から MONTHS_AHEAD か月先まで
  for (let offset = -1; offset <= MONTHS_AHEAD; offset++) {
    const target = shiftMonth(year, month, offset)
    const json = await ctx.fetchText(`${BASE}/api_event/`, {
      method: 'POST',
      form: { date: `${target.year}-${target.month}` },
    })
    let hasUpcoming = false
    for (const [key, dates] of parseCalendarApi(json)) {
      keys.add(key)
      const merged = calendar.get(key) ?? new Set<ISODate>()
      for (const date of dates) {
        merged.add(date)
        if (date >= ctx.today) hasUpcoming = true
      }
      calendar.set(key, merged)
    }

    // カレンダー API は1日につき1公演しか返さない。同日に複数ある場合に備えて一覧ページも見る
    //（一覧に出るのはこれからの公演だけなので、これからの日付がある月に限る）。
    if (hasUpcoming) {
      const listUrl = `${BASE}/schedule/?date=${target.year}-${pad2(target.month)}`
      const listHtml = await ctx.fetchText(listUrl)
      if (!isListPage(listHtml)) problems.push(`${listUrl}: イベント一覧のページとして読み取れない`)
      for (const key of parseListKeys(listHtml)) keys.add(key)
    }
  }

  const drafts: EventDraft[] = []
  const warnings: string[] = []
  let privateCount = 0
  for (const key of [...keys].sort((a, b) => Number(a) - Number(b))) {
    const url = `${BASE}/schedule/${key}/`
    const result = parseDetail(await ctx.fetchText(url), url, calendar.get(key) ?? [])
    if (result.kind === 'event') drafts.push(result.draft)
    else if (result.kind === 'private') privateCount++
    else warnings.push(`${url}: ${result.reason}`)
  }

  ctx.log(`東京ガーデンシアター: 詳細ページ ${keys.size} 件 → 公演 ${drafts.length} 件、非公開 ${privateCount} 件`)
  return { drafts, problems, warnings }
}

export const tokyoGardenTheaterSource: Source = { facility: FACILITY, collect }
