/** チケット販売サイトの検索リンク。 */
import { getFacility, lastDateOf, type EventRecord, type ISODate } from '@ariake/shared'

export const TICKET_PLATFORMS = [
  {
    id: 'pia',
    name: 'チケットぴあ',
    color: 'bg-red-600',
    buildUrl: (query: string) => `https://t.pia.jp/pia/search_all.do?kw=${encodeURIComponent(query)}`,
  },
  {
    id: 'lawson',
    name: 'ローチケ',
    color: 'bg-sky-600',
    buildUrl: (query: string) => `https://l-tike.com/search/?keyword=${encodeURIComponent(query)}`,
  },
  {
    id: 'eplus',
    name: 'イープラス',
    color: 'bg-orange-500',
    buildUrl: (query: string) => `https://eplus.jp/sf/search?keyword=${encodeURIComponent(query)}`,
  },
] as const

/** チケット検索を出すのは、これから開催されるライブ・スポーツだけ。 */
export function canSearchTickets(event: EventRecord, today: ISODate): boolean {
  return (
    (event.category === 'live' || event.category === 'sports') &&
    event.status === 'scheduled' &&
    event.facility !== 'ariake-garden' &&
    lastDateOf(event) >= today
  )
}

const TOUR_MARKERS = [
  'LIVE',
  'TOUR',
  'CONCERT',
  'ARENA',
  'HALL',
  'ANNIVERSARY',
  'PRESENTS',
  'ONE-?MAN',
  'ワンマン',
  'FAN\\s?MEETING',
  'FES',
  'FESTIVAL',
  'Vol\\.?',
  'Cup',
  'ライブ',
  'ツアー',
  'フェス',
  'コンサート',
  '公演',
  '周年',
  'アニバーサリー',
  'シリーズ',
]
const ORDINAL = '\\d+(?:st|nd|rd|th|周年)'
const BEFORE_TOUR_MARKER = new RegExp(`^(.+?)(?=\\s+(?:${TOUR_MARKERS.join('|')}|${ORDINAL})(?:\\s|$))`, 'i')

/**
 * 公演名を検索しやすい形に縮める。
 * 括弧・引用符で始まる副題や、"TOUR 2026 …" のようなツアー名以降を落とす。
 */
export function simplifyTitle(title: string): string {
  let query = title
    .trim()
    .replace(/[　\s]+/g, ' ')
    .replace(/\s*×\s*/g, ' × ')

  // "Sammy presents NEW HORIZON FEST 2026" の主題は presents の後ろ（前は冠スポンサー・主催者）
  const presented = /^.+?\s+presents\s+(.+)$/i.exec(query)
  if (presented) query = (presented[1] as string).replace(/^[「『]/, '').replace(/[」』]$/, '')

  // 全角の括弧・波ダッシュ以降を落とす。半角の括弧・引用符は、直前に空白があるときだけ
  //（"BΛBY'S" のようなアポストロフィで切らないため）。
  const japaneseBracket = /^(.+?)\s*[「『（［【＜〜～]/.exec(query)
  const asciiBracket = /^(.+?)\s+[(["“”‘']/.exec(query)
  if (japaneseBracket) query = japaneseBracket[1] as string
  else if (asciiBracket) query = asciiBracket[1] as string

  const beforeMarker = BEFORE_TOUR_MARKER.exec(query)
  if (beforeMarker) query = beforeMarker[1] as string

  return query.trim() || title.trim()
}

/**
 * 出演者欄から、検索に使う1組の名前を取り出す。
 * "SEAL ／ シール"（別表記）や "AKLO / ZORN"（2組）は先頭の名前で探せる。
 * 3組以上の列挙や長い出演者欄は検索語に向かないので null（公演名で探す）。
 */
function primaryAct(performers: string): string | null {
  const parts = performers
    .split(/[、,／/]|\s{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
  const first = parts[0]
  if (!first || parts.length > 2 || first.length > 24 || /他$|・.+・/.test(performers)) return null
  return first
}

/** 検索語: 出演者が1〜2組なら先頭の名前、その名前、そうでなければ縮めた公演名。末尾に会場名を付ける。 */
export function buildTicketQuery(event: Pick<EventRecord, 'title' | 'performers' | 'facility'>): string {
  const base = (event.performers ? primaryAct(event.performers) : null) ?? simplifyTitle(event.title)
  const facilityName = getFacility(event.facility).name
  return base.includes(facilityName) ? base : `${base} ${facilityName}`
}
