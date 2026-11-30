import { FACILITIES, getFacility, isISODate } from '@ariake/shared'
import { describe, expect, it } from 'vitest'
import { ACCESS_CHECKED_ON, OPERATOR_SITES, VENUE_ACCESS } from './access'

/** 各路線に実在する駅のうち、会場の最寄りとして載せうるもの */
const STATIONS_BY_RAIL_LINE: Record<string, string[]> = {
  ゆりかもめ: ['有明駅', '有明テニスの森駅', '新豊洲駅', '青海駅', '東京ビッグサイト駅'],
  りんかい線: ['国際展示場駅', '東雲駅', '東京テレポート駅'],
}

describe('会場別アクセス', () => {
  it('すべての会場について、1件ずつ載せている', () => {
    expect(VENUE_ACCESS.map((venue) => venue.facility)).toEqual(FACILITIES.map((facility) => facility.id))
  })

  it('出典は、その会場の公式サイト（イベント一覧と同じドメイン）', () => {
    for (const venue of VENUE_ACCESS) {
      const source = new URL(venue.sourceUrl)
      expect(source.protocol).toBe('https:')
      expect(source.host).toBe(new URL(getFacility(venue.facility).officialUrl).host)
    }
  })

  it('徒歩分数は公式の表記（「徒歩N分」「徒歩約N分」）か、無し', () => {
    for (const venue of VENUE_ACCESS) {
      expect(venue.lines.length).toBeGreaterThan(0)
      for (const line of venue.lines) {
        expect(line.stops.length).toBeGreaterThan(0)
        for (const stop of line.stops) {
          expect(stop.name).not.toBe('')
          if (stop.walk !== null) expect(stop.walk).toMatch(/^徒歩約?\d{1,2}分$/)
        }
      }
    }
  })

  it('鉄道は、その路線に実在する駅だけを載せている（路線と駅の取り違えを防ぐ）', () => {
    for (const venue of VENUE_ACCESS) {
      const rail = venue.lines.filter((line) => line.line in STATIONS_BY_RAIL_LINE)
      // どの会場にも、ゆりかもめ・りんかい線の両方の最寄り駅がある
      expect(rail.map((line) => line.line).sort(), venue.facility).toEqual(Object.keys(STATIONS_BY_RAIL_LINE).sort())
      for (const line of rail) {
        for (const stop of line.stops) expect(STATIONS_BY_RAIL_LINE[line.line], `${venue.facility} ${line.line}`).toContain(stop.name)
      }
    }
  })

  it('駅名（「〜駅」）を、鉄道以外の路線に載せるのは、公式がそう案内している場合だけ', () => {
    // 東京ビッグサイトの公式は、BRT の降車場所を「国際展示場駅」と案内している
    const allowed = new Set(['tokyo-big-sight 東京BRT 国際展示場駅'])
    for (const venue of VENUE_ACCESS) {
      for (const line of venue.lines) {
        if (line.line in STATIONS_BY_RAIL_LINE) continue
        for (const stop of line.stops) {
          if (stop.name.endsWith('駅')) expect(allowed, `${venue.facility} ${line.line} ${stop.name}`).toContain(`${venue.facility} ${line.line} ${stop.name}`)
        }
      }
    }
  })

  it('同じ会場に、同じ路線・同じ駅を重ねて載せていない', () => {
    for (const venue of VENUE_ACCESS) {
      const lines = venue.lines.map((line) => line.line)
      expect(new Set(lines).size).toBe(lines.length)
      for (const line of venue.lines) {
        const stops = line.stops.map((stop) => stop.name)
        expect(new Set(stops).size).toBe(stops.length)
      }
    }
  })

  it('確認日は暦日の形式', () => {
    expect(isISODate(ACCESS_CHECKED_ON)).toBe(true)
  })
})

describe('各社の公式サイト', () => {
  it('https のリンクで、名前が重複しない', () => {
    for (const site of OPERATOR_SITES) expect(new URL(site.url).protocol).toBe('https:')
    const names = OPERATOR_SITES.map((site) => site.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('会場別アクセスに出てくる路線・事業者は、すべて公式サイトへのリンクがある', () => {
    const linked = new Set(OPERATOR_SITES.map((site) => site.name))
    for (const venue of VENUE_ACCESS) {
      for (const line of venue.lines) expect(linked, `${line.line} の公式サイトが無い`).toContain(line.line)
    }
  })

  it('どの会場にも出てこない事業者のリンクを残していない', () => {
    const used = new Set(VENUE_ACCESS.flatMap((venue) => venue.lines.map((line) => line.line)))
    for (const site of OPERATOR_SITES) expect(used, site.name).toContain(site.name)
  })
})
