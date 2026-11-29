/**
 * 画面の状態（表示中のタブ・日付・絞り込み）と URL の相互変換。
 * URL を共有すれば同じ画面が開けるようにする。
 */
import { isCategoryId, isFacilityId, isISODate, type CategoryId, type FacilityId, type ISODate } from '@ariake/shared'

export const VIEW_IDS = ['day', 'month', 'calendar', 'transport'] as const
export type ViewId = (typeof VIEW_IDS)[number]

export interface Filters {
  facility: FacilityId | null
  category: CategoryId | null
}

export interface UrlState {
  view: ViewId
  /** 表示する日。null は「今日」。 */
  date: ISODate | null
  filters: Filters
}

export const NO_FILTERS: Filters = { facility: null, category: null }

// 旧バージョンの共有 URL（?facility=ariakeGarden&category=music）も開けるようにする。
// Map にしているのは、素のオブジェクトだと "constructor" や "toString" のような
// URL の値がプロトタイプのメンバーに当たってしまうため。
const LEGACY_FACILITY_KEYS = new Map<string, FacilityId>([
  ['ariakeGarden', 'ariake-garden'],
  ['tokyoGardenTheatre', 'tokyo-garden-theater'],
  ['ariakeArena', 'ariake-arena'],
  ['toyotaArenaTokyo', 'toyota-arena-tokyo'],
  ['tokyoBigSight', 'tokyo-big-sight'],
])

const LEGACY_CATEGORY_KEYS = new Map<string, CategoryId>([
  ['music', 'live'],
  ['exhibition', 'expo'],
  ['anime', 'fair'],
  ['food', 'shop'],
  ['fashion', 'shop'],
])

const isViewId = (value: string | null): value is ViewId => VIEW_IDS.includes(value as ViewId)

export function parseUrlState(params: URLSearchParams): UrlState {
  const viewParam = params.get('view')
  const dateParam = params.get('date')
  const facilityParam = params.get('facility')
  const categoryParam = params.get('category')

  const facility = isFacilityId(facilityParam) ? facilityParam : (LEGACY_FACILITY_KEYS.get(facilityParam ?? '') ?? null)
  const category = isCategoryId(categoryParam) ? categoryParam : (LEGACY_CATEGORY_KEYS.get(categoryParam ?? '') ?? null)

  return {
    view: isViewId(viewParam) ? viewParam : 'day',
    date: isISODate(dateParam) ? dateParam : null,
    filters: { facility, category },
  }
}

/** 既定値（今日・日ビュー・絞り込みなし）は URL に出さない。何も無ければ空文字。 */
export function serializeUrlState(state: UrlState): string {
  const params = new URLSearchParams()
  if (state.view !== 'day') params.set('view', state.view)
  if (state.date !== null) params.set('date', state.date)
  if (state.filters.facility !== null) params.set('facility', state.filters.facility)
  if (state.filters.category !== null) params.set('category', state.filters.category)
  const query = params.toString()
  return query ? `?${query}` : ''
}

export function hasActiveFilters(filters: Filters): boolean {
  return filters.facility !== null || filters.category !== null
}
