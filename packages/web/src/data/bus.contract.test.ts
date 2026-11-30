import { parseBusDataset, readBusDeparture } from '@ariake/shared'
import { describe, expect, it } from 'vitest'
import raw from './bus.json'
import { BUS_OFFICIAL_URL, busDataset } from './busTimetable'

// 配置の前に、実際に配るバス時刻表（bus.json）が画面で使える形かを確かめる。
// 個々の時刻は固定しない（ダイヤが変われば、ファイルごと作り直される）。
describe('bus.json（実際に配るバス時刻表）', () => {
  it('Web が期待する形になっている', () => {
    expect(() => parseBusDataset(raw)).not.toThrow()
  })

  it('停留所ごとに系統・方面があり、どの方面にも便がある', () => {
    expect(busDataset.stops.length).toBeGreaterThan(0)
    for (const stop of busDataset.stops) {
      for (const route of stop.routes) {
        for (const direction of route.directions) {
          const where = `${stop.name} ${route.name} ${direction.destination}行`
          expect(direction.schedules.length, where).toBeGreaterThan(0)
          for (const schedule of direction.schedules) {
            expect(schedule.departures.every((entry) => readBusDeparture(entry) !== null), where).toBe(true)
          }
        }
      }
    }
  })

  it('平日・土曜・休日のダイヤを、多くの方面が持っている（公式カレンダーに無い日の代わりに使う）', () => {
    const directions = busDataset.stops.flatMap((stop) => stop.routes.flatMap((route) => route.directions))
    const withWeekday = directions.filter((direction) => direction.schedules.some((schedule) => schedule.kinds.includes('weekday')))
    expect(withWeekday.length).toBeGreaterThan(directions.length / 2)
  })

  it('公式の時刻表へのリンクは https', () => {
    expect(new URL(BUS_OFFICIAL_URL).protocol).toBe('https:')
  })
})
