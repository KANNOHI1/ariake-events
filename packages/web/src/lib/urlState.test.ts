import { describe, expect, it } from 'vitest'
import { NO_FILTERS, hasActiveFilters, parseUrlState, serializeUrlState } from './urlState'

const parse = (query: string) => parseUrlState(new URLSearchParams(query))

describe('parseUrlState', () => {
  it('何も無ければ、今日の日ビュー・絞り込みなし', () => {
    expect(parse('')).toEqual({ view: 'day', date: null, filters: NO_FILTERS })
  })

  it('タブ・日付・絞り込みを読む', () => {
    expect(parse('view=calendar&date=2026-12-05&facility=tokyo-big-sight&category=expo')).toEqual({
      view: 'calendar',
      date: '2026-12-05',
      filters: { facility: 'tokyo-big-sight', category: 'expo' },
    })
  })

  it('不正な値は既定値にする', () => {
    expect(parse('view=week&date=2026-13-40&facility=unknown&category=xyz')).toEqual({
      view: 'day',
      date: null,
      filters: NO_FILTERS,
    })
  })

  it('オブジェクトの組み込みメンバーと同名の値を、絞り込みとして扱わない', () => {
    for (const value of ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty']) {
      expect(parse(`facility=${value}&category=${value}`).filters).toEqual(NO_FILTERS)
    }
  })

  it('旧バージョンの共有 URL の値を読み替える', () => {
    expect(parse('facility=ariakeGarden&category=music').filters).toEqual({ facility: 'ariake-garden', category: 'live' })
    expect(parse('facility=tokyoGardenTheatre&category=exhibition').filters).toEqual({
      facility: 'tokyo-garden-theater',
      category: 'expo',
    })
    expect(parse('category=anime').filters.category).toBe('fair')
    expect(parse('category=sports').filters.category).toBe('sports')
  })
})

describe('serializeUrlState', () => {
  it('既定の状態は空文字にする（URL を汚さない）', () => {
    expect(serializeUrlState({ view: 'day', date: null, filters: NO_FILTERS })).toBe('')
  })

  it('既定と違う項目だけを出す', () => {
    expect(serializeUrlState({ view: 'month', date: null, filters: NO_FILTERS })).toBe('?view=month')
    expect(
      serializeUrlState({ view: 'day', date: '2026-12-05', filters: { facility: 'ariake-arena', category: null } })
    ).toBe('?date=2026-12-05&facility=ariake-arena')
  })

  it('読み戻すと元の状態に戻る', () => {
    const state = {
      view: 'calendar' as const,
      date: '2027-01-09',
      filters: { facility: 'toyota-arena-tokyo' as const, category: 'sports' as const },
    }
    expect(parse(serializeUrlState(state).slice(1))).toEqual(state)
  })
})

describe('hasActiveFilters', () => {
  it('どちらか一方でも指定されていれば true', () => {
    expect(hasActiveFilters(NO_FILTERS)).toBe(false)
    expect(hasActiveFilters({ facility: 'ariake-arena', category: null })).toBe(true)
    expect(hasActiveFilters({ facility: null, category: 'live' })).toBe(true)
  })
})
