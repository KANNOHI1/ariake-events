'use client'

import 'leaflet/dist/leaflet.css'
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet'
import type { RouteData } from '../data/timetable'

export type MapFilter = 'all' | RouteData['tabGroup']

interface Props {
  routes: RouteData[]
  activeFilter: MapFilter
}

const COLORS: Record<RouteData['tabGroup'], string> = {
  rail: '#1e3a5f',
  brt: '#16a34a',
  bus: '#f97316',
}

interface Spot {
  key: string
  lat: number
  lng: number
  routes: RouteData[]
}

/** 同じ座標の路線を1地点にまとめる。 */
export function groupByLocation(routes: readonly RouteData[]): Spot[] {
  const spots = new Map<string, Spot>()
  for (const route of routes) {
    const key = `${route.coords.lat},${route.coords.lng}`
    const spot = spots.get(key) ?? { key, lat: route.coords.lat, lng: route.coords.lng, routes: [] }
    spot.routes.push(route)
    spots.set(key, spot)
  }
  return [...spots.values()]
}

export default function MapView({ routes, activeFilter }: Props) {
  const visibleRoutes = activeFilter === 'all' ? routes : routes.filter((route) => route.tabGroup === activeFilter)

  return (
    <MapContainer center={[35.6345, 139.793]} zoom={15} style={{ height: '100%', width: '100%' }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {groupByLocation(visibleRoutes).map((spot) => {
        const color = COLORS[(spot.routes[0] as RouteData).tabGroup]
        const stations = [...new Set(spot.routes.map((route) => route.station))]
        return (
          <CircleMarker
            key={spot.key}
            center={[spot.lat, spot.lng]}
            pathOptions={{ color, fillColor: color, fillOpacity: 0.9 }}
            radius={10}
          >
            <Popup>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">{stations.join(' / ')}</p>
                <p className="text-xs text-slate-600">{spot.routes.map((route) => route.name).join('・')}</p>
              </div>
            </Popup>
          </CircleMarker>
        )
      })}
    </MapContainer>
  )
}
