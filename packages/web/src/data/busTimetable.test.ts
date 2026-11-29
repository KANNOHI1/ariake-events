import { isISODate } from '@ariake/shared'
import { describe, expect, it } from 'vitest'
import { toMinutes, type DayType } from '../lib/transport'
import { BUS_OFFICIAL_URL, BUS_TIMETABLE_REVISED_ON, busStops } from './busTimetable'

// ここで確かめるのは「データとして筋が通っているか」だけで、個々の時刻は固定しない。
// ダイヤ改正で時刻を入れ替えても、筋の通ったデータなら通る。
const DAY_TYPES: DayType[] = ['weekday', 'saturday', 'holiday']

const allDirections = () =>
  busStops.flatMap((stop) =>
    stop.routes.flatMap((route) => route.directions.map((direction) => ({ stop: stop.name, route: route.name, direction })))
  )

describe('バス時刻表のデータ', () => {
  it('停留所・系統・行き先に、空や重複が無い', () => {
    const stops = busStops.map((stop) => stop.name)
    expect(stops.length).toBeGreaterThan(0)
    expect(new Set(stops).size).toBe(stops.length)
    for (const stop of busStops) {
      const routes = stop.routes.map((route) => route.name)
      expect(routes.length, stop.name).toBeGreaterThan(0)
      expect(new Set(routes).size, stop.name).toBe(routes.length)
      for (const route of stop.routes) {
        const labels = route.directions.map((direction) => direction.label)
        expect(labels.length, `${stop.name} ${route.name}`).toBeGreaterThan(0)
        expect(new Set(labels).size, `${stop.name} ${route.name}`).toBe(labels.length)
        for (const label of labels) expect(label).toMatch(/行$/)
      }
    }
  })

  it('時刻は "HH:MM" で、平日・土曜・休日のすべてがあり、昇順に並んでいる', () => {
    for (const { stop, route, direction } of allDirections()) {
      for (const dayType of DAY_TYPES) {
        const times = direction[dayType]
        const where = `${stop} ${route} ${direction.label} ${dayType}`
        expect(times.length, where).toBeGreaterThan(0)
        for (const time of times) expect(time, where).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
        const minutes = times.map(toMinutes)
        expect(minutes.every((value, index) => index === 0 || value > (minutes[index - 1] as number)), where).toBe(true)
      }
    }
  })

  it('別の停留所の時刻を流用していない（同じ系統・同じ行き先で、時刻が完全に一致する停留所は無い）', () => {
    const seen = new Map<string, string>()
    for (const { stop, route, direction } of allDirections()) {
      for (const dayType of DAY_TYPES) {
        const key = `${route}|${direction.label}|${dayType}|${direction[dayType].join(',')}`
        expect(seen.get(key), `${stop} ${route} ${direction.label} ${dayType} が ${seen.get(key)} と同じ`).toBeUndefined()
        seen.set(key, stop)
      }
    }
  })

  it('同じ系統が通る停留所どうしは、同じ便が数分ずれて並ぶ（時刻の入れ違い・行き先の取り違えを防ぐ）', () => {
    // 同じ系統・同じ行き先を持つ停留所の組ごとに、対応する便の時刻差を調べる。
    // 近くの停留所なので、差は毎便ほぼ同じ（同じ向きに 1〜5 分）になるはず。
    const byRouteAndDirection = new Map<string, Array<{ stop: string; direction: (typeof busStops)[number]['routes'][number]['directions'][number] }>>()
    for (const { stop, route, direction } of allDirections()) {
      const key = `${route} ${direction.label}`
      byRouteAndDirection.set(key, [...(byRouteAndDirection.get(key) ?? []), { stop, direction }])
    }
    let compared = 0
    for (const [key, entries] of byRouteAndDirection) {
      for (let a = 0; a < entries.length; a++) {
        for (let b = a + 1; b < entries.length; b++) {
          const first = entries[a] as (typeof entries)[number]
          const second = entries[b] as (typeof entries)[number]
          for (const dayType of DAY_TYPES) {
            const from = first.direction[dayType]
            const to = second.direction[dayType]
            const where = `${key} ${dayType}: ${first.stop} と ${second.stop}`
            // 途中止まりの便があっても、本数の差は高々1本
            expect(Math.abs(from.length - to.length), where).toBeLessThanOrEqual(1)
            const diffs = from.slice(0, Math.min(from.length, to.length)).map((time, index) => toMinutes(to[index] as string) - toMinutes(time))
            const signs = new Set(diffs.map(Math.sign))
            expect([...signs], where).toHaveLength(1) // どの便も、同じ向きにずれている
            expect(signs.has(0), where).toBe(false)
            for (const diff of diffs) expect(Math.abs(diff), where).toBeLessThanOrEqual(5)
            compared++
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(0) // 比べる組が1つも無ければ、この確認は意味を持たない
  })

  it('時刻を載せていない系統（otherRoutes）は、時刻を載せた系統と重ならない', () => {
    for (const stop of busStops) {
      const listed = new Set(stop.routes.map((route) => route.name))
      for (const name of stop.otherRoutes ?? []) expect(listed.has(name), `${stop.name} ${name}`).toBe(false)
    }
  })

  it('改正日は暦日の形式で、公式の時刻表は https', () => {
    expect(isISODate(BUS_TIMETABLE_REVISED_ON)).toBe(true)
    expect(new URL(BUS_OFFICIAL_URL).protocol).toBe('https:')
  })
})
