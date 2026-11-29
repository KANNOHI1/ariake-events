import { isISODate } from '@ariake/shared'
import { describe, expect, it } from 'vitest'
import { toMinutes } from '../lib/transport'
import { BUS_TIMETABLE_REVISED_ON, busStops, type DirectionSchedule } from './busTimetable'

const DAY_TYPES = ['weekday', 'saturday', 'holiday'] as const

const allDirections = () =>
  busStops.flatMap((stop) =>
    stop.routes.flatMap((route) => route.directions.map((direction) => ({ stop: stop.name, route: route.name, direction })))
  )

describe('バス時刻表のデータ', () => {
  it('停留所は路線に沿った順（東京テレポート側 → 東雲側）', () => {
    expect(busStops.map((stop) => stop.name)).toEqual(['有明二丁目', '有明小中学校前', '都橋住宅前'])
  })

  it('停留所ごとに、時刻を入力した系統を載せている', () => {
    expect(busStops.map((stop) => [stop.name, stop.routes.map((route) => route.name)])).toEqual([
      ['有明二丁目', ['海01']],
      ['有明小中学校前', ['海01', '都05-2', '東16']],
      ['都橋住宅前', ['海01']],
    ])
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

  it('同じ系統の隣り合う停留所は、時刻が数分ずれている（海01）', () => {
    const kai01 = (stopName: string, label: string): DirectionSchedule => {
      const direction = busStops
        .find((stop) => stop.name === stopName)
        ?.routes.find((route) => route.name === '海01')
        ?.directions.find((entry) => entry.label === label)
      if (!direction) throw new Error(`${stopName} 海01 ${label} が無い`)
      return direction
    }
    // 門前仲町行は 有明二丁目 → 有明小中学校前 → 都橋住宅前 の順に通る（東京テレポート行は逆）
    const offsets = (from: string, to: string, label: string) => {
      const a = kai01(from, label).weekday
      const b = kai01(to, label).weekday
      expect(b).toHaveLength(a.length)
      return b.map((time, index) => toMinutes(time) - toMinutes(a[index] as string))
    }
    for (const diff of offsets('有明二丁目', '有明小中学校前', '門前仲町行')) expect([1, 2]).toContain(diff)
    for (const diff of offsets('有明小中学校前', '都橋住宅前', '門前仲町行')) expect(diff).toBe(1)
    for (const diff of offsets('都橋住宅前', '有明小中学校前', '東京テレポート行')) expect(diff).toBe(1)
    for (const diff of offsets('有明小中学校前', '有明二丁目', '東京テレポート行')) expect([2, 3]).toContain(diff)
  })

  it('入力した時刻表の、始発・終発が変わっていない', () => {
    const ends = (stopName: string, routeName: string, index: number) => {
      const direction = busStops.find((stop) => stop.name === stopName)?.routes.find((route) => route.name === routeName)
        ?.directions[index] as DirectionSchedule
      return DAY_TYPES.map((dayType) => [direction[dayType][0], direction[dayType].at(-1)])
    }
    expect(ends('有明小中学校前', '海01', 0)).toEqual([['06:47', '21:50'], ['06:50', '21:50'], ['06:48', '21:51']])
    expect(ends('有明二丁目', '海01', 1)).toEqual([['06:35', '22:24'], ['06:50', '22:24'], ['07:05', '22:23']])
    expect(ends('都橋住宅前', '海01', 1)).toEqual([['06:32', '22:21'], ['06:47', '22:21'], ['07:02', '22:38']])
    expect(ends('有明小中学校前', '都05-2', 0)).toEqual([['06:44', '22:04'], ['06:46', '21:07'], ['06:55', '20:58']])
    expect(ends('有明小中学校前', '東16', 1)).toEqual([['08:17', '21:45'], ['08:15', '21:25'], ['08:05', '21:09']])
  })

  it('時刻を載せていない系統（otherRoutes）は、時刻を載せた系統と重ならない', () => {
    for (const stop of busStops) {
      const listed = new Set(stop.routes.map((route) => route.name))
      for (const name of stop.otherRoutes ?? []) expect(listed.has(name), `${stop.name} ${name}`).toBe(false)
    }
  })

  it('改正日は暦日の形式', () => {
    expect(isISODate(BUS_TIMETABLE_REVISED_ON)).toBe(true)
  })
})
