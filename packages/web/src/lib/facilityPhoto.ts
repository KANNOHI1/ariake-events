import type { FacilityId } from '@ariake/shared'

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

const PHOTOS: Record<FacilityId, string> = {
  'ariake-garden': '/facilities/ariake-garden.jpg',
  'tokyo-garden-theater': '/facilities/tokyo-garden-theater.webp',
  'ariake-arena': '/facilities/ariake-arena.jpg',
  'toyota-arena-tokyo': '/facilities/toyota-arena.jpg',
  'tokyo-big-sight': '/facilities/tokyo-bigsight.jpg',
}

/** イベント画像が無い・読み込めないときに使う、施設の外観写真。 */
export function facilityPhotoOf(facility: FacilityId): string {
  return `${BASE_PATH}${PHOTOS[facility]}`
}
