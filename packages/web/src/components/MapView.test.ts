import { describe, expect, it, vi } from 'vitest'

// 地図ライブラリ本体は読み込まない（座標のまとめ方だけを確かめる）
vi.mock('leaflet/dist/leaflet.css', () => ({}))
vi.mock('react-leaflet', () => ({ CircleMarker: () => null, MapContainer: () => null, Popup: () => null, TileLayer: () => null }))

import { timetable, type RouteData } from '../data/timetable'
import { groupByLocation } from './MapView'

const route = (name: string, station: string, lat: number, lng: number): RouteData => ({
  name,
  station,
  walkMinutes: 1,
  tabGroup: 'bus',
  stops: [],
  coords: { lat, lng },
  directions: [],
})

describe('groupByLocation', () => {
  it('同じ座標の路線を1地点にまとめる（印が重なって下の路線を開けなくなるのを防ぐ）', () => {
    const spots = groupByLocation([
      route('海01', '有明小中学校前', 35.6385, 139.7965),
      route('都05-2', '有明小中学校前', 35.6385, 139.7965),
      route('りんかい線', '国際展示場駅', 35.6344, 139.7915),
    ])
    expect(spots.map((spot) => spot.routes.map((r) => r.name))).toEqual([['海01', '都05-2'], ['りんかい線']])
  })

  it('実際の時刻表データで、同じ地点に印が重ならない', () => {
    const spots = groupByLocation(timetable)
    const keys = spots.map((spot) => spot.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(spots.reduce((sum, spot) => sum + spot.routes.length, 0)).toBe(timetable.length)
    expect(spots.length).toBeLessThan(timetable.length) // 同じ停留所を通る路線がまとまっている
  })
})
